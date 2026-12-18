#!/usr/bin/env python3
"""
《707 动物合租屋》Pilot A（Gemini 原生中文音画同出）14 秒张嘴口型测试样片精剪脚本
- 绝不用证物遮挡嘴型、绝不加 BGM 掩盖真实语音质量，纯粹硬考：
  1) 贤哥/菲姐自然张嘴口型同步度与防人牙表现
  2) 原生中文吐字准确率、情绪起伏与音色贴合度
"""
from __future__ import annotations
import argparse
import json
import subprocess
from pathlib import Path

BASE = Path("/Users/zhouhongli/my-projects/707-animal-apartment/research-lipsync-voice/pilot-A")
EP01 = Path("/Users/zhouhongli/my-projects/707-animal-apartment/ep01-canned-fish")
RAW = BASE / "raw"
BUILD = BASE / "build"
FINAL = BASE / "final"
BUILD.mkdir(parents=True, exist_ok=True)
FINAL.mkdir(parents=True, exist_ok=True)

W, H, FPS, SR = 1080, 1920, 24, 48000


def run(cmd: list[str]):
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"CMD failed:\n{' '.join(cmd)}\nSTDERR:\n{res.stderr[-1500:]}")


def ffprobe_dur(path: Path) -> float:
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        text=True,
    ).strip()
    return float(out)


def cut_av(src: Path, out: Path, start: float, end: float, gain: float = 1.0, fade_ms: int = 25):
    dur = max(0.2, end - start)
    f_sec = fade_ms / 1000.0
    vf = (
        f"scale={W}:{H}:force_original_aspect_ratio=increase:flags=lanczos,"
        f"crop={W}:{H},fps={FPS},format=yuv420p,setsar=1"
    )
    af = (
        f"volume={gain:.3f},aresample={SR},aformat=channel_layouts=stereo,"
        f"afade=t=in:st=0:d={f_sec:.3f},afade=t=out:st={max(0.0, dur - f_sec):.3f}:d={f_sec:.3f}"
    )
    run([
        "ffmpeg", "-y", "-v", "error",
        "-ss", f"{start:.3f}", "-t", f"{dur:.3f}", "-i", str(src),
        "-vf", vf, "-af", af,
        "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-ar", str(SR), "-ac", "2",
        str(out),
    ])
    return ffprobe_dur(out)


def cut_video_with_sfx(src: Path, out: Path, start: float, dur: float, sfx_wav: Path | None = None, sfx_gain: float = 0.55):
    vf = (
        f"scale={W}:{H}:force_original_aspect_ratio=increase:flags=lanczos,"
        f"crop={W}:{H},fps={FPS},format=yuv420p,setsar=1"
    )
    if sfx_wav and sfx_wav.exists():
        run([
            "ffmpeg", "-y", "-v", "error",
            "-ss", f"{start:.3f}", "-t", f"{dur:.3f}", "-i", str(src),
            "-i", str(sfx_wav),
            "-f", "lavfi", "-t", f"{dur:.3f}", "-i", f"anullsrc=r={SR}:cl=stereo",
            "-filter_complex",
            f"[1:a]aresample={SR},aformat=channel_layouts=stereo,volume={sfx_gain:.3f},adelay=50|50[sfx];"
            f"[2:a][sfx]amix=inputs=2:duration=first:normalize=0[aout]",
            "-map", "0:v:0", "-map", "[aout]",
            "-vf", vf,
            "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "192k", "-ar", str(SR), "-ac", "2",
            "-shortest", str(out),
        ])
    else:
        run([
            "ffmpeg", "-y", "-v", "error",
            "-ss", f"{start:.3f}", "-t", f"{dur:.3f}", "-i", str(src),
            "-f", "lavfi", "-t", f"{dur:.3f}", "-i", f"anullsrc=r={SR}:cl=stereo",
            "-map", "0:v:0", "-map", "1:a:0",
            "-vf", vf,
            "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "192k", "-ar", str(SR), "-ac", "2",
            "-shortest", str(out),
        ])
    return ffprobe_dur(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dog-start", type=float, default=0.0)
    ap.add_argument("--dog-end", type=float, default=6.0)
    ap.add_argument("--cat-start", type=float, default=0.0)
    ap.add_argument("--cat-end", type=float, default=5.0)
    ap.add_argument("--dog-gain", type=float, default=1.2)
    ap.add_argument("--cat-gain", type=float, default=1.2)
    args = ap.parse_args()

    dog_raw = RAW / "dog_speak.mp4"
    cat_raw = RAW / "cat_speak.mp4"
    assert dog_raw.exists() and cat_raw.exists(), "Missing dog_speak.mp4 or cat_speak.mp4 in raw/"

    segs = []
    # 1) 贤哥急藏罐头开场钩子 (1.5s)
    s1 = BUILD / "01_hide_can.mp4"
    d1 = cut_av(EP01 / "clips/clip01.mp4", s1, 0.4, 1.9, gain=0.65)
    segs.append(("01_hide_can", s1, d1))

    # 2) 贤哥张嘴说话测点（原声无遮掩）
    s2 = BUILD / "02_dog_speak.mp4"
    d2 = cut_av(dog_raw, s2, args.dog_start, args.dog_end, gain=args.dog_gain)
    segs.append(("02_dog_speak", s2, d2))

    # 3) 完好阳台防盗锁物理打脸 (1.3s + 轻叮)
    s3 = BUILD / "03_balcony_lock.mp4"
    d3 = cut_video_with_sfx(EP01 / "build_tmp/S04_balcony_lock.mp4", s3, 0.0, 1.3,
                            EP01 / "audio/sfx/sfx_ding_awkward.wav", sfx_gain=0.45)
    segs.append(("03_balcony_lock", s3, d3))

    # 4) 菲姐张嘴说话测点（原声无遮掩）
    s4 = BUILD / "04_cat_speak.mp4"
    d4 = cut_av(cat_raw, s4, args.cat_start, args.cat_end, gain=args.cat_gain)
    segs.append(("04_cat_speak", s4, d4))

    # 5) 领巾鱼肉渣铁证特写 (1.25s + 悬疑噔)
    s5 = BUILD / "05_clue_fish.mp4"
    d5 = cut_video_with_sfx(EP01 / "build_tmp/S07_clue_fish.mp4", s5, 0.0, 1.25,
                            EP01 / "audio/sfx/sfx_dun_2.wav", sfx_gain=0.55)
    segs.append(("05_clue_fish", s5, d5))

    # 6) 贤哥眼神闪躲石化收尾 (0.9s)
    s6 = BUILD / "06_dog_freeze.mp4"
    d6 = cut_av(EP01 / "clips/clip03.mp4", s6, 7.2, 8.1, gain=0.35)
    segs.append(("06_dog_freeze", s6, d6))

    concat_txt = BUILD / "concat.txt"
    concat_txt.write_text("\n".join(f"file '{p}'" for _, p, _ in segs), encoding="utf-8")

    final_mp4 = FINAL / "707_pilotA_lipsync_14s.mp4"
    run([
        "ffmpeg", "-y", "-v", "error",
        "-f", "concat", "-safe", "0", "-i", str(concat_txt),
        "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-ar", str(SR), "-ac", "2",
        "-movflags", "+faststart",
        str(final_mp4),
    ])

    # 生成波形对照检验版 + 抽帧拼图
    wave_mp4 = FINAL / "707_pilotA_wavecheck.mp4"
    run([
        "ffmpeg", "-y", "-v", "error", "-i", str(final_mp4),
        "-filter_complex",
        "[0:v]scale=540:960[v];[0:a]aformat=channel_layouts=mono,showwaves=s=540x160:mode=line:rate=24:colors=cyan[w];[v][w]vstack=shortest=1[outv]",
        "-map", "[outv]", "-map", "0:a:0",
        "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k",
        str(wave_mp4),
    ])

    qc_jpg = FINAL / "pilotA_qc_sheet.jpg"
    run([
        "ffmpeg", "-y", "-v", "error", "-i", str(final_mp4),
        "-vf", "fps=1.0,scale=270:-1,tile=5x4",
        "-frames:v", "1", "-update", "1",
        str(qc_jpg),
    ])

    timeline = []
    cur = 0.0
    for name, p, dur in segs:
        timeline.append({"name": name, "t_start": round(cur, 3), "t_end": round(cur + dur, 3), "dur": round(dur, 3)})
        cur += dur
    (FINAL / "timeline.json").write_text(json.dumps({"total": round(cur, 3), "segments": timeline}, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"DONE: {final_mp4} ({cur:.2f}s)")


if __name__ == "__main__":
    main()
