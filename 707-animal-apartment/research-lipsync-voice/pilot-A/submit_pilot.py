#!/usr/bin/env python3
"""
后台向 Gemini Mac 客户端主窗口提交 10 秒 9:16 视频生成任务（跳过小浮窗 window-id 误判）。
用法: python3 submit_pilot.py <prompt_txt> <img1> [img2 ...]
"""
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

CLI = os.environ.get("ORCA_CLI_COMMAND", "Orca")
APP = "com.google.GeminiMacOS"


def comp(cmd: str, *args, full_tree: bool = False):
    extra = ["--full-tree"] if (full_tree and cmd != "get-app-state") else []
    res = subprocess.run(
        [CLI, "computer", cmd, *args, "--app", APP, "--no-screenshot", *extra, "--json"],
        capture_output=True,
        text=True,
    )
    if res.returncode != 0:
        raise RuntimeError(f"orca computer {cmd} failed: {res.stdout} {res.stderr}")
    return json.loads(res.stdout)


def find_idx(pattern: str, tree: str):
    for raw in tree.splitlines():
        line = raw.strip()
        m = re.match(r"^(\d+)\s+(.*)$", line)
        if m and re.search(pattern, m.group(2)):
            return int(m.group(1)), m.group(2)
    return None, None


def set_clipboard_image(img_path: str):
    script = f'set the clipboard to (read (POSIX file "{img_path}") as «class PNGf»)'
    subprocess.run(["osascript", "-e", script], check=True)


def clear_draft_attachments():
    for _ in range(10):
        st = comp("get-app-state")
        idx, _ = find_idx(r"button Preview attachment", st["result"]["snapshot"]["treeText"])
        if idx is None:
            break
        subprocess.run(
            [
                CLI, "computer", "perform-secondary-action",
                "--app", APP,
                "--element-index", str(idx), "--action", "移除附件",
                "--no-screenshot", "--json",
            ],
            capture_output=True, text=True,
        )
        time.sleep(0.25)


def open_clean_video_composer() -> str:
    st = comp("get-app-state")
    tree = st["result"]["snapshot"]["treeText"]
    new_idx, _ = find_idx(r"button 发起新对话$", tree)
    if new_idx:
        comp("click", "--element-index", str(new_idx))
        time.sleep(0.5)

    st = comp("get-app-state")
    tree = st["result"]["snapshot"]["treeText"]
    chat_idx, _ = find_idx(r"button 对话$", tree)
    if chat_idx is not None:
        comp("click", "--element-index", str(chat_idx))
        time.sleep(0.4)
        st = comp("get-app-state")
        tree = st["result"]["snapshot"]["treeText"]

    if not find_idx(r"text entry area .*描述要创作的视频", tree)[0]:
        att_idx, _ = find_idx(r"button 附加$", tree)
        if att_idx is None:
            raise RuntimeError("Cannot find 附加 button")
        comp("click", "--element-index", str(att_idx))
        time.sleep(0.4)
        st2 = comp("get-app-state")
        gv_idx, _ = find_idx(r"menu item 生成视频", st2["result"]["snapshot"]["treeText"])
        if gv_idx is None:
            raise RuntimeError(f"Cannot find 生成视频 menu item in:\n{st2['result']['snapshot']['treeText'][-1200:]}")
        comp("click", "--element-index", str(gv_idx))
        time.sleep(0.8)

    clear_draft_attachments()

    # 确保时长 = 10 秒
    st = comp("get-app-state")
    tree = st["result"]["snapshot"]["treeText"]
    dur_idx, dur_desc = find_idx(r"button 视频时长", tree)
    if dur_idx and "10 秒" not in (dur_desc or ""):
        comp("click", "--element-index", str(dur_idx))
        time.sleep(0.35)
        st2 = comp("get-app-state")
        m_idx, _ = find_idx(r"menu item 10 秒", st2["result"]["snapshot"]["treeText"])
        if m_idx:
            comp("click", "--element-index", str(m_idx))
            time.sleep(0.3)

    # 确保宽高比 = 纵向 (9:16)
    for _ in range(3):
        st = comp("get-app-state")
        tree = st["result"]["snapshot"]["treeText"]
        rat_idx, rat_desc = find_idx(r"button 视频宽高比", tree)
        if not rat_idx or "纵向" in (rat_desc or ""):
            break
        comp("click", "--element-index", str(rat_idx))
        time.sleep(0.35)
        st2 = comp("get-app-state")
        v_idx, _ = find_idx(r"menu item 纵向", st2["result"]["snapshot"]["treeText"])
        if v_idx:
            comp("click", "--element-index", str(v_idx))
            time.sleep(0.4)

    st = comp("get-app-state")
    tree = st["result"]["snapshot"]["treeText"]
    _, dur_desc = find_idx(r"button 视频时长", tree)
    _, rat_desc = find_idx(r"button 视频宽高比", tree)
    print(f"Composer ready -> {dur_desc} | {rat_desc}", flush=True)
    return tree


def submit_clip(prompt_file: str, images: list[str]):
    tree = open_clean_video_composer()
    box_idx, _ = find_idx(r"text entry area .*描述要创作的视频", tree)
    if box_idx is None:
        raise RuntimeError("Cannot find video input box")

    for img in images:
        set_clipboard_image(img)
        st = comp("get-app-state")
        tree_now = st["result"]["snapshot"]["treeText"]
        box_idx, _ = find_idx(r"text entry area .*描述要创作的视频", tree_now)
        try:
            comp("click", "--element-index", str(box_idx))
            time.sleep(0.2)
        except Exception:
            pass
        comp("hotkey", "--key", "CmdOrCtrl+V")
        time.sleep(1.2)

    prompt = Path(prompt_file).read_text(encoding="utf-8").strip()
    st = comp("get-app-state")
    tree = st["result"]["snapshot"]["treeText"]
    att_count = sum(1 for l in tree.splitlines() if "Preview attachment" in l)
    print(f"Attached {att_count}/{len(images)} images for {Path(prompt_file).name}", flush=True)
    if att_count != len(images):
        raise RuntimeError(f"Expected {len(images)} attachments, got {att_count}")

    box_idx, _ = find_idx(r"text entry area .*描述要创作的视频", tree)
    comp("set-value", "--element-index", str(box_idx), "--value", prompt)

    # 等待附件上传完成，button 提交 可点击（最多 30 秒）
    sub_idx = None
    for _ in range(30):
        time.sleep(1.0)
        st = comp("get-app-state")
        tree = st["result"]["snapshot"]["treeText"]
        if "busy indicator" in tree:
            continue
        idx, _ = find_idx(r"button 提交$", tree)
        if idx is not None:
            sub_idx = idx
            break
    if sub_idx is None:
        raise RuntimeError("Timed out waiting for enabled 提交 button")

    st_after = comp("click", "--element-index", str(sub_idx), full_tree=True)
    title = st_after["result"]["snapshot"]["window"]["title"]
    print(f"SUBMITTED OK -> {title}", flush=True)
    time.sleep(2.0)


if __name__ == "__main__":
    submit_clip(sys.argv[1], sys.argv[2:])
