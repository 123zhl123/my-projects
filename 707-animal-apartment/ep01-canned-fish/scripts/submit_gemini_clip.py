#!/usr/bin/env python3
"""
一键后台向本地 Gemini Mac 客户端提交 10 秒 9:16 视频生成任务（带附件上传完成等待）。
用法: python3 submit_gemini_clip.py <prompt_txt> <img1> [img2 ...]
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


def find_main_window_id() -> str:
    out = subprocess.check_output([CLI, "computer", "list-windows", "--app", APP, "--json"], text=True)
    data = json.loads(out)
    for w in data["result"]["windows"]:
        if w.get("title") != "用量限额" and w.get("width", 0) >= 800:
            return str(w["id"])
    return str(data["result"]["windows"][0]["id"])


def comp(cmd: str, *args, win_id: str, full_tree: bool = False):
    extra = ["--full-tree"] if (full_tree and cmd != "get-app-state") else []
    res = subprocess.run(
        [CLI, "computer", cmd, *args, "--app", APP, "--window-id", win_id, "--no-screenshot", *extra, "--json"],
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


def clear_draft_attachments(win_id: str):
    for _ in range(10):
        st = comp("get-app-state", win_id=win_id)
        idx, _ = find_idx(r"button Preview attachment", st["result"]["snapshot"]["treeText"])
        if idx is None:
            break
        subprocess.run(
            [
                CLI, "computer", "perform-secondary-action",
                "--app", APP, "--window-id", win_id,
                "--element-index", str(idx), "--action", "移除附件",
                "--no-screenshot", "--json",
            ],
            capture_output=True, text=True,
        )
        time.sleep(0.25)


def open_clean_video_composer(win_id: str) -> str:
    st = comp("get-app-state", win_id=win_id)
    tree = st["result"]["snapshot"]["treeText"]
    new_idx, _ = find_idx(r"button 发起新对话$", tree)
    if new_idx:
        comp("click", "--element-index", str(new_idx), win_id=win_id)
        time.sleep(0.5)

    st = comp("get-app-state", win_id=win_id)
    tree = st["result"]["snapshot"]["treeText"]
    vid_idx, _ = find_idx(r"button (?:\(selected\) )?视频$", tree)
    if vid_idx is None:
        raise RuntimeError("Cannot find 视频 sidebar button")
    comp("click", "--element-index", str(vid_idx), win_id=win_id)
    time.sleep(0.7)

    clear_draft_attachments(win_id)

    st = comp("get-app-state", win_id=win_id)
    tree = st["result"]["snapshot"]["treeText"]

    # 确保时长 = 10 秒
    dur_idx, dur_desc = find_idx(r"button 视频时长", tree)
    if dur_idx and "10 秒" not in (dur_desc or ""):
        st2 = comp("click", "--element-index", str(dur_idx), win_id=win_id, full_tree=True)
        m_idx, _ = find_idx(r"menu item 10 秒", st2["result"]["snapshot"]["treeText"])
        if m_idx:
            comp("click", "--element-index", str(m_idx), win_id=win_id)
            time.sleep(0.3)

    # 确保宽高比 = 纵向 (9:16)（失败重试一次防止菜单瞬时收起）
    for _ in range(2):
        st = comp("get-app-state", win_id=win_id)
        tree = st["result"]["snapshot"]["treeText"]
        rat_idx, rat_desc = find_idx(r"button 视频宽高比", tree)
        if not rat_idx or "纵向" in (rat_desc or ""):
            break
        st2 = comp("click", "--element-index", str(rat_idx), win_id=win_id, full_tree=True)
        v_idx, _ = find_idx(r"menu item 纵向", st2["result"]["snapshot"]["treeText"])
        if v_idx:
            try:
                comp("click", "--element-index", str(v_idx), win_id=win_id)
                time.sleep(0.3)
            except Exception:
                time.sleep(0.3)

    st = comp("get-app-state", win_id=win_id)
    return st["result"]["snapshot"]["treeText"]


def submit_clip(prompt_file: str, images: list[str]):
    win_id = find_main_window_id()
    tree = open_clean_video_composer(win_id)
    box_idx, _ = find_idx(r"text entry area .*描述要创作的视频", tree)
    if box_idx is None:
        raise RuntimeError("Cannot find video input box")

    for img in images:
        set_clipboard_image(img)
        st = comp("get-app-state", win_id=win_id)
        box_idx, _ = find_idx(r"text entry area .*描述要创作的视频", st["result"]["snapshot"]["treeText"])
        comp("click", "--element-index", str(box_idx), win_id=win_id)
        time.sleep(0.2)
        comp("hotkey", "--key", "CmdOrCtrl+V", win_id=win_id)
        time.sleep(0.9)

    prompt = Path(prompt_file).read_text(encoding="utf-8").strip()
    st = comp("get-app-state", win_id=win_id)
    tree = st["result"]["snapshot"]["treeText"]
    att_count = sum(1 for l in tree.splitlines() if "Preview attachment" in l)
    print(f"Attached {att_count}/{len(images)} images for {Path(prompt_file).name}", flush=True)
    if att_count != len(images):
        raise RuntimeError(f"Expected {len(images)} attachments, got {att_count}")

    box_idx, _ = find_idx(r"text entry area .*描述要创作的视频", tree)
    comp("set-value", "--element-index", str(box_idx), "--value", prompt, win_id=win_id)

    # 等待附件上传完成，button 提交 可点击（最多 25 秒）
    sub_idx = None
    for _ in range(25):
        time.sleep(1.0)
        st = comp("get-app-state", win_id=win_id)
        tree = st["result"]["snapshot"]["treeText"]
        if "busy indicator" in tree:
            continue
        idx, _ = find_idx(r"button 提交$", tree)
        if idx is not None:
            sub_idx = idx
            break
    if sub_idx is None:
        raise RuntimeError("Timed out waiting for enabled 提交 button")

    st_after = comp("click", "--element-index", str(sub_idx), win_id=win_id, full_tree=True)
    title = st_after["result"]["snapshot"]["window"]["title"]
    print(f"SUBMITTED OK -> {title}", flush=True)
    time.sleep(1.8)


if __name__ == "__main__":
    submit_clip(sys.argv[1], sys.argv[2:])
