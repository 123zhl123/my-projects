#!/usr/bin/env python3
"""
《707 动物合租屋》EP01《顶级罐头失窃案》电影级 60 秒竖屏喜剧成片总剪辑脚本
- 1080x1920 9:16 竖屏 24fps 高清画质
- 8 段 Gemini 动态实拍片段精准掐头去尾（剔除 Clip5 双罐重影）+ 3 段 GPT 6.3 高清特写动感推镜 + 急刹黑白石化微震定格
- 声画精准卡点：保留轻微原始环境音 + 10 句双角情绪配音 + 7 组喜剧 SFX + 温暖情景剧 BGM 智能闪避/高潮骤停
- Pillow 高清抗锯齿双色描边喜剧字幕 + 综艺感瞬间花字 + 片尾《707 · EP01》卡片
"""
import json
import math
import subprocess
import wave
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

BASE = Path("/Users/zhouhongli/my-projects/707-animal-apartment/ep01-canned-fish")
CLIPS = BASE / "clips"
IMGS = BASE / "storyboard-images"
AUDIO = BASE / "audio"
LINES = AUDIO / "lines"
SFX = AUDIO / "sfx"
BUILD = BASE / "build_tmp"
FINAL = BASE / "final"
BUILD.mkdir(parents=True, exist_ok=True)
FINAL.mkdir(parents=True, exist_ok=True)

W, H, FPS = 1080, 1920, 24
SR = 44100
FONT_PATH = "/System/Library/Fonts/Hiragino Sans GB.ttc"
if not Path(FONT_PATH).exists():
    FONT_PATH = "/System/Library/Fonts/STHeiti Medium.ttc"


def run(cmd: list[str]):
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"CMD failed:\n{' '.join(cmd)}\nSTDERR:\n{res.stderr[-1500:]}")


def ffprobe_dur(path: Path) -> float:
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        text=True,
    ).strip()
    return float(out)


def read_wav_mono(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as wf:
        assert wf.getnchannels() == 1 and wf.getsampwidth() == 2
        raw = wf.readframes(wf.getnframes())
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0


def save_wav_mono(path: Path, samples: np.ndarray, sr: int = SR):
    samples = np.clip(samples, -0.97, 0.97)
    pcm = (samples * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def extract_video_segment(src: Path, out: Path, start: float, end: float, speed: float = 1.0, extra_vf: str = ""):
    """裁切视频片段并统一转成 1080x1920 24fps yuv420p（带微调自然电影感对比度与清晰度），同时导出原生环境音 wav"""
    dur = end - start
    vf_list = [
        f"scale={W}:{H}:force_original_aspect_ratio=increase:flags=lanczos",
        f"crop={W}:{H}",
        "eq=contrast=1.03:saturation=1.04",
        "unsharp=3:3:0.35:3:3:0.0",
    ]
    if abs(speed - 1.0) > 1e-3:
        vf_list.append(f"setpts={1.0/speed:.5f}*PTS")
    if extra_vf:
        vf_list.append(extra_vf)
    vf_list.append(f"fps={FPS},format=yuv420p")

    run([
        "ffmpeg", "-y", "-v", "error",
        "-ss", f"{start:.3f}", "-t", f"{dur:.3f}", "-i", str(src),
        "-vf", ",".join(vf_list),
        "-an",
        "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p",
        str(out),
    ])

    # 导出对应环境音（静音或低音量铺底，保留物理动作声如爪步、罐头、门响）
    aud_out = out.with_suffix(".wav")
    af = f"atempo={speed:.4f}" if abs(speed - 1.0) > 1e-3 else "anull"
    run([
        "ffmpeg", "-y", "-v", "error",
        "-ss", f"{start:.3f}", "-t", f"{dur:.3f}", "-i", str(src),
        "-vn", "-af", af, "-ar", str(SR), "-ac", "1",
        str(aud_out),
    ])
    return ffprobe_dur(out)


def make_kenburns_clip(img_path: Path, out: Path, dur: float, z_start: float = 1.0, z_end: float = 1.15, cx: float = 0.5, cy: float = 0.5, shake: bool = False, grayscale: bool = False):
    """用 Pillow+FFmpeg 逐帧渲染绝对平滑无抖动的电影级推镜/震动定格片段"""
    frames = max(1, int(round(dur * FPS)))
    im = Image.open(img_path).convert("RGB")
    # 先放大到高于目标尺寸的源图保证无损裁切缩放
    base_w = int(W * 1.35)
    base_h = int(H * 1.35)
    # 按 9:16 裁剪填满
    src_ratio = im.width / im.height
    tgt_ratio = W / H
    if src_ratio > tgt_ratio:
        nh = im.height
        nw = int(nh * tgt_ratio)
        left = (im.width - nw) // 2
        im = im.crop((left, 0, left + nw, nh))
    else:
        nw = im.width
        nh = int(nw / tgt_ratio)
        top = (im.height - nh) // 2
        im = im.crop((0, top, nw, top + nh))
    im = im.resize((base_w, base_h), Image.Resampling.LANCZOS)
    if grayscale:
        # 保留极微冷色调的电影石化感
        g = im.convert("L")
        arr = np.stack([np.array(g) * 0.92, np.array(g) * 0.95, np.array(g) * 1.02], axis=-1)
        im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))

    cmd = [
        "ffmpeg", "-y", "-v", "error",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
        "-i", "-",
        "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p",
        str(out),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for f in range(frames):
        p = f / max(1, frames - 1)
        # ease-out 缓动更有电影推镜冲击感
        pe = 1.0 - (1.0 - p) ** 2.2
        z = z_start + (z_end - z_start) * pe
        cw = base_w / z
        ch = base_h / z
        dx = math.sin(f * 2.7) * 14.0 if shake else 0.0
        dy = math.cos(f * 3.1) * 10.0 if shake else 0.0
        x0 = max(0, min(base_w - cw, base_w * cx - cw / 2 + dx))
        y0 = max(0, min(base_h - ch, base_h * cy - ch / 2 + dy))
        frame_im = im.crop((x0, y0, x0 + cw, y0 + ch)).resize((W, H), Image.Resampling.BILINEAR)
        proc.stdin.write(frame_im.tobytes())
    proc.stdin.close()
    if proc.wait() != 0:
        raise RuntimeError(f"KenBurns encode failed for {out}")
    # 写静音环境音
    save_wav_mono(out.with_suffix(".wav"), np.zeros(int(round(dur * SR)), dtype=np.float32))
    return ffprobe_dur(out)


def extract_frame_png(src_mp4: Path, t: float, out_png: Path):
    run(["ffmpeg", "-y", "-v", "error", "-ss", f"{t:.3f}", "-i", str(src_mp4), "-frames:v", "1", str(out_png)])


def build_video_segments():
    """
    构建全部 13 个严丝合缝的视频分镜片段，返回 (segments_info, total_duration)
    每个 seg 记录精确起止时间 [t_start, t_end]，供配音、SFX、字幕精准卡点！
    """
    specs = [
        # S01: Clip 1 藏罐头 -> 听见门响秒坐抱枕 (8.4s: 0.3s-8.7s)
        ("S01_hide_sit", "clip", CLIPS / "clip01.mp4", 0.3, 8.7, 1.0, 0.28),
        # S02: Clip 2 菲姐优雅推门走进客厅 -> 站上茶几闻油渍 -> 抬头冷眼 (8.6s: 0.2s-8.8s)
        ("S02_cat_enter", "clip", CLIPS / "clip02.mp4", 0.2, 8.8, 1.0, 0.28),
        # S03: Clip 3 金毛抬爪装受伤卖惨 + 摇头晃脑吹牛 (8.6s: 0.2s-8.8s)
        ("S03_dog_brag", "clip", CLIPS / "clip03.mp4", 0.2, 8.8, 1.0, 0.15),
        # S04: 物理打脸特写！紧闭的阳台防盗锁 (2.5s 缓推)
        ("S04_balcony_lock", "kb", IMGS / "06_balcony_locked.png", 2.5, (1.02, 1.15, 0.5, 0.48, False, False), 0.0),
        # S05: Clip 4 菲姐绕圈压迫逼近，金毛紧张贴耳偷瞄 (6.6s: 0.0s-6.6s)
        ("S05_cat_prowl", "clip", CLIPS / "clip04.mp4", 0.0, 6.6, 1.0, 0.22),
        # S06: 悬疑铁证特写 1：抱枕缝金色罐头拉环急推 (1.25s)
        ("S06_clue_tab", "kb", IMGS / "08a_clue_pulltab.png", 1.25, (1.02, 1.18, 0.52, 0.55, False, False), 0.0),
        # S07: 悬疑铁证特写 2：领巾沾着粉色金枪鱼肉渣急推 (1.35s)
        ("S07_clue_fish", "kb", IMGS / "08b_clue_bandana_fish.png", 1.35, (1.02, 1.20, 0.52, 0.52, False, False), 0.0),
        # S08a: Clip 5 前段：菲姐一爪狠掀抱枕起势 (1.45s: 0.0s-1.45s，干净避开 1.6-4.0 双罐重影！)
        ("S08a_slap_pillow", "clip", CLIPS / "clip05.mp4", 0.0, 1.45, 1.0, 0.35),
        # S08b: Clip 5 后段：单个空罐滚地 + 菲姐帅气纵身跃上茶几高位俯视 (4.8s: 4.3s-9.1s)
        ("S08b_jump_table", "clip", CLIPS / "clip05.mp4", 4.3, 9.1, 1.0, 0.30),
        # S09a: Clip 6 前段：茶几高位冷漠审判，金毛僵硬仰视石化 (3.2s: 0.0s-3.2s)
        ("S09a_high_judge", "clip", CLIPS / "clip06.mp4", 0.0, 3.2, 1.0, 0.18),
        # S09b: Clip 6 后段：金毛猛地起身撒腿沿走廊狂奔冲向玄关门！(5.0s: 3.2s-8.2s)
        ("S09b_dog_escape", "clip", CLIPS / "clip06.mp4", 3.2, 8.2, 1.0, 0.38),
        # S10a: Clip 7 前段：菲姐霸气横身堵门逼停大金毛（0.50x 戏剧慢放延展至 ~5.6s，完整说完“罐头上周过期了”再停顿 0.15s 接黑白定格！）
        ("S10a_door_block", "clip", CLIPS / "clip07.mp4", 0.45, 3.25, 0.50, 0.10),
        # S10b: 急刹石化瞬间黑白抽色微震定格 (1.25s，配震耳欲聋肚子咕噜声！)
        ("S10b_freeze_shock", "freeze", (CLIPS / "clip07.mp4", 3.10), 1.25, (1.04, 1.15, 0.62, 0.42, True, True), 0.0),
        # S10c: Clip 7 后段：金毛 180° 夹尾狂奔冲进走廊卫生间消失，猫淡定目送 (3.8s: 3.5s-7.3s)
        ("S10c_toilet_dash", "clip", CLIPS / "clip07.mp4", 3.5, 7.3, 1.0, 0.42),
        # S11: Clip 8 沙发背高位女王优雅舔爪 -> 斜睨镜头腹黑收尾 (7.0s: 1.7s-8.7s)
        ("S11_cat_queen", "clip", CLIPS / "clip08.mp4", 1.7, 8.7, 1.0, 0.25),
    ]

    timeline = []
    cur_t = 0.0
    for item in specs:
        name, kind = item[0], item[1]
        out_mp4 = BUILD / f"{name}.mp4"
        if kind == "clip":
            _, _, src, st, ed, spd, env_gain = item
            dur = extract_video_segment(src, out_mp4, st, ed, speed=spd)
        elif kind == "kb":
            _, _, img, dur_req, kb_args, env_gain = item
            dur = make_kenburns_clip(img, out_mp4, dur_req, *kb_args)
        elif kind == "freeze":
            _, _, (src_mp4, ft), dur_req, kb_args, env_gain = item
            fpng = BUILD / f"{name}_frame.png"
            extract_frame_png(src_mp4, ft, fpng)
            dur = make_kenburns_clip(fpng, out_mp4, dur_req, *kb_args)
        else:
            raise ValueError(kind)

        rec = {
            "name": name,
            "file": str(out_mp4),
            "wav": str(out_mp4.with_suffix(".wav")),
            "t_start": round(cur_t, 3),
            "t_end": round(cur_t + dur, 3),
            "duration": round(dur, 3),
            "env_gain": env_gain,
        }
        timeline.append(rec)
        print(f"SEG {name:18s} | {rec['t_start']:6.2f}s -> {rec['t_end']:6.2f}s ({dur:5.2f}s)")
        cur_t += dur

    print(f"TOTAL VIDEO DURATION: {cur_t:.2f}s")
    return timeline, cur_t


def build_master_audio(timeline: list[dict], total_dur: float) -> tuple[Path, list[dict]]:
    """精准对齐时间轴混音：原生轻环境音 + 10 句对白 + 7 组喜剧 SFX + 智能闪避情景喜剧 BGM"""
    total_n = int(round((total_dur + 0.5) * SR))
    seg_map = {s["name"]: s for s in timeline}

    # 1) 拼接原视频低音量物理环境音（门响/爪步/扒拉，增加极高真实感）
    env_track = np.zeros(total_n, dtype=np.float32)
    for s in timeline:
        if s["env_gain"] <= 0:
            continue
        w = read_wav_mono(Path(s["wav"]))
        i0 = int(round(s["t_start"] * SR))
        ln = min(len(w), total_n - i0)
        if ln > 0:
            # 边缘 40ms 淡入淡出防爆音
            fade = min(int(0.04 * SR), ln // 4)
            if fade > 0:
                w[:fade] *= np.linspace(0, 1, fade)
                w[ln - fade : ln] *= np.linspace(1, 0, fade)
            env_track[i0 : i0 + ln] += w[:ln] * s["env_gain"]

    # 2) 对白轨道（根据每个分镜的真实起止秒数精准卡点，含 J-cut / L-cut 声画错位！）
    manifest = {x["id"]: x for x in json.loads((AUDIO / "lines_manifest.json").read_text(encoding="utf-8"))}

    # 精准台词入点设计（逐秒对齐画面动作高潮！）
    dialogue_placements = [
        # 金毛藏完罐头、听到门响一屁股坐稳抱枕偷瞄门口 -> 内心 OS
        ("L01_dog_os", seg_map["S01_hide_sit"]["t_start"] + 5.15),
        # 菲姐推门走进茶几闻完空碟、缓缓抬头冷眼 -> 开问三百八的金枪鱼
        ("L02_cat_ask", seg_map["S02_cat_enter"]["t_start"] + 5.45),
        # 金毛高抬前爪卖惨、摇头晃脑激情甩锅“破窗而入”
        ("L03_dog_brag", seg_map["S03_dog_brag"]["t_start"] + 0.15),
        # 刚切到紧闭防盗锁的阳台门，停顿 0.45s 物理打脸 -> 菲姐冷笑“哦？破窗而入？”
        ("L04_cat_oh", seg_map["S04_balcony_lock"]["t_start"] + 0.45),
        # 切回菲姐绕圈逼近 -> 金毛语速狂飙圆谎“缩骨功张三”
        ("L05_dog_lie", seg_map["S05_cat_prowl"]["t_start"] + 0.25),
        # J-cut！猫跳上茶几那一刻开口 -> 无缝延续到 S09a 茶几高位冷视审判！
        ("L06_cat_expose", seg_map["S08b_jump_table"]["t_start"] + 1.05),
        # 金毛猛起身撒腿沿走廊狂奔冲向门口 -> “卧槽嫁祸于我！下楼追凶！”
        ("L07_dog_run", seg_map["S09b_dog_escape"]["t_start"] + 0.15),
        # 玄关门前猫横身霸气堵门逼停大金毛 -> “不用追了，那罐头上周过期了...”
        ("L08_cat_expired", seg_map["S10a_door_block"]["t_start"] + 0.10),
        # 金毛 180° 夹尾狂奔冲进卫生间 -> 渐远走廊混响惨叫“菲姐！厕所卷纸还有吗！”
        ("L09_dog_toilet", seg_map["S10c_toilet_dash"]["t_start"] + 0.55),
        # 沙发背高位女王优雅舔爪斜睨镜头 -> “其实没过期，我逗他的。不过下个月伙食费归我管了。”
        ("L10_cat_ending", seg_map["S11_cat_queen"]["t_start"] + 0.35),
    ]

    voice_track = np.zeros(total_n, dtype=np.float32)
    voice_activity = np.zeros(total_n, dtype=np.float32)
    subtitle_events = []

    for lid, t0 in dialogue_placements:
        info = manifest[lid]
        w = read_wav_mono(Path(info["file"]))
        i0 = int(round(t0 * SR))
        ln = min(len(w), total_n - i0)
        if ln > 0:
            voice_track[i0 : i0 + ln] += w[:ln] * 0.96
            # 标记人声活跃区用于 BGM 智能闪避（前后各留 120ms 缓冲）
            p0 = max(0, i0 - int(0.12 * SR))
            p1 = min(total_n, i0 + ln + int(0.15 * SR))
            voice_activity[p0:p1] = 1.0
        # 10 句双色人物字幕（长句自动按前后半句分屏显示，绝不拥挤贴边！）
        sub_txt = info["subtitle"]
        if lid == "L03_dog_brag":
            mid_t = t0 + info["duration"] * 0.54
            subtitle_events.append({"id": f"{lid}_a", "speaker": "dog", "text": "菲姐别提了！咱家进大盗了！身高八尺野猫破窗而入！", "t_start": round(t0, 3), "t_end": round(mid_t, 3)})
            subtitle_events.append({"id": f"{lid}_b", "speaker": "dog", "text": "我大战三百回合，还是没护住你的鱼！", "t_start": round(mid_t + 0.02, 3), "t_end": round(t0 + info["duration"], 3)})
        elif lid == "L06_cat_expose":
            mid_t = t0 + info["duration"] * 0.48
            subtitle_events.append({"id": f"{lid}_a", "speaker": "cat", "text": "好一个缩骨功张三——偷完鱼把空盒藏你屁股底下？", "t_start": round(t0, 3), "t_end": round(mid_t, 3)})
            subtitle_events.append({"id": f"{lid}_b", "speaker": "cat", "text": "还顺手给你领巾抹块鱼肉当小费？", "t_start": round(mid_t + 0.02, 3), "t_end": round(t0 + info["duration"], 3)})
        else:
            subtitle_events.append({
                "id": lid,
                "speaker": info["speaker"],
                "text": sub_txt,
                "t_start": round(t0, 3),
                "t_end": round(t0 + info["duration"], 3),
            })
        print(f"LINE {lid:16s} | {t0:6.2f}s -> {t0+info['duration']:6.2f}s | {info['subtitle']}")

    # 3) 喜剧音效精准卡点（灵魂！）
    sfx_track = np.zeros(total_n, dtype=np.float32)
    sfx_cues = [
        # S01 4.2s 门口清脆咔哒声（大金毛猛然抬头扭身坐抱枕！）
        ("sfx_door_click.wav", seg_map["S01_hide_sit"]["t_start"] + 4.15, 0.92),
        # S04 阳台防盗锁切入瞬间 -> 物理打脸“叮——”
        ("sfx_ding_awkward.wav", seg_map["S04_balcony_lock"]["t_start"] + 0.05, 0.80),
        # S06 抱枕金色拉环急推 -> 悬疑“噔！”
        ("sfx_dun_1.wav", seg_map["S06_clue_tab"]["t_start"] + 0.02, 0.85),
        # S07 领巾鱼肉渣急推 -> 悬疑高半音“噔！”
        ("sfx_dun_2.wav", seg_map["S07_clue_fish"]["t_start"] + 0.02, 0.92),
        # S08a 掀抱枕瞬间 -> 黑胶急停刹车 + S08b 金属罐头当啷滚地！
        ("sfx_record_scratch.wav", seg_map["S08a_slap_pillow"]["t_start"] + 0.55, 0.72),
        ("sfx_can_clatter.wav", seg_map["S08b_jump_table"]["t_start"] + 0.05, 0.95),
        # S10b 急刹黑白石化定格瞬间 -> 肚子“咕噜噜噜——”爆笑音效！
        ("sfx_stomach_growl.wav", seg_map["S10b_freeze_shock"]["t_start"] + 0.08, 0.95),
        # S11 菲姐说完“下个月伙食费归我管了”瞬间 -> 经典都市情景喜剧爵士三连音尾奏！
        ("sfx_jazz_outro.wav", seg_map["S11_cat_queen"]["t_start"] + 5.15, 0.78),
    ]
    for sfx_name, t0, gain in sfx_cues:
        w = read_wav_mono(SFX / sfx_name)
        i0 = int(round(t0 * SR))
        ln = min(len(w), total_n - i0)
        if ln > 0:
            sfx_track[i0 : i0 + ln] += w[:ln] * gain
        print(f"SFX  {sfx_name:22s} | at {t0:6.2f}s (gain={gain})")

    # 4) 情景喜剧 BGM 轨道（智能闪避 + 三个黄金“骤停静音包袱位”！）
    bgm_raw = read_wav_mono(SFX / "bgm_sitcom_loop.wav")
    bgm_track = np.zeros(total_n, dtype=np.float32)
    ln_bgm = min(len(bgm_raw), total_n)
    bgm_track[:ln_bgm] = bgm_raw[:ln_bgm]

    # 平滑人声闪避包络（无人说话时 0.22，说话时压到 0.095，绝不吵嘴）
    win = int(0.18 * SR)
    kernel = np.ones(win, dtype=np.float32) / win
    smooth_act = np.convolve(voice_activity, kernel, mode="same")
    bgm_env = 0.22 - 0.125 * np.clip(smooth_act, 0, 1)

    # 喜剧灵魂：在物理打脸、揭穿铁证与肚子咕噜反转位，BGM 瞬间骤停静音放大喜剧反差！
    mute_zones = [
        (seg_map["S04_balcony_lock"]["t_start"], seg_map["S04_balcony_lock"]["t_end"]),
        (seg_map["S06_clue_tab"]["t_start"], seg_map["S08b_jump_table"]["t_start"] + 1.2),
        (seg_map["S10b_freeze_shock"]["t_start"] - 0.1, seg_map["S11_cat_queen"]["t_start"] + 0.2),
        (seg_map["S11_cat_queen"]["t_start"] + 5.05, total_dur + 0.5),
    ]
    for ms, me in mute_zones:
        a = max(0, int(round(ms * SR)))
        b = min(total_n, int(round(me * SR)))
        bgm_env[a:b] = 0.0

    # 片头 0.3s 淡入
    fin = int(0.3 * SR)
    bgm_env[:fin] *= np.linspace(0, 1, fin)
    bgm_track *= bgm_env

    # 5) 最终总混音 + 轻软限幅保证高响度零削波
    master = voice_track * 1.05 + sfx_track * 0.90 + bgm_track + env_track * 0.65
    # 轻微柔和限幅（tanh soft limiter）
    peak = np.max(np.abs(master)) + 1e-9
    if peak > 0.92:
        master = np.tanh(master / peak * 1.15) * 0.94

    master_wav = BUILD / "master_audio.wav"
    save_wav_mono(master_wav, master[: int(round(total_dur * SR))])
    return master_wav, subtitle_events


def render_overlay_png(out_png: Path, kind: str, text: str = "", speaker: str = ""):
    """使用 Pillow 渲染高清透明抗锯齿影视字幕/花字 PNG"""
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    if kind == "subtitle":
        # 自动按每行 14 字优雅换行（最多两行，绝不贴边）
        max_chars = 14
        lines = []
        t = text.strip()
        if len(t) <= max_chars:
            lines = [t]
        else:
            mid = len(t) // 2
            best = None
            for idx in range(max(4, mid - 5), min(len(t) - 3, mid + 6)):
                if t[idx] in "，。！？—…：":
                    best = idx + 1
                    break
            split_at = best if best else mid
            lines = [t[:split_at].strip(), t[split_at:].strip()]

        font = ImageFont.truetype(FONT_PATH, 44)
        tag_font = ImageFont.truetype(FONT_PATH, 30)

        # 角色色系
        if speaker == "dog":
            fill_color = (255, 228, 122, 255)   # 奶油浅金黄
            stroke_color = (38, 24, 12, 255)
            badge_bg = (52, 74, 118, 225)       # 呼应金毛藏青格纹领巾
            badge_text = "贤哥"
        else:
            fill_color = (255, 250, 244, 255)   # 暖高级白
            stroke_color = (34, 18, 22, 255)
            badge_bg = (128, 34, 48, 230)       # 呼应狸花猫暗酒红项圈
            badge_text = "菲姐"

        base_y = 1480 if len(lines) == 2 else 1520
        # 顶部小角色铭牌居中
        tb = draw.textbbox((0, 0), badge_text, font=tag_font)
        tw, th = tb[2] - tb[0], tb[3] - tb[1]
        bx0 = (W - (tw + 34)) // 2
        by0 = base_y - 52
        draw.rounded_rectangle([bx0, by0, bx0 + tw + 34, by0 + th + 14], radius=16, fill=badge_bg)
        draw.text((bx0 + 17, by0 + 6), badge_text, font=tag_font, fill=(255, 252, 245, 255))

        for li, line in enumerate(lines):
            bb = draw.textbbox((0, 0), line, font=font, stroke_width=6)
            lw = bb[2] - bb[0]
            x = (W - lw) // 2
            y = base_y + li * 66
            # 柔和底部投影
            draw.text((x + 3, y + 4), line, font=font, fill=(0, 0, 0, 150), stroke_width=6, stroke_fill=(0, 0, 0, 150))
            draw.text((x, y), line, font=font, fill=fill_color, stroke_width=6, stroke_fill=stroke_color)

    elif kind == "pop":
        # 综艺感瞬间吐槽花字（放在画面上方醒目位置）
        font = ImageFont.truetype(FONT_PATH, 62)
        bb = draw.textbbox((0, 0), text, font=font, stroke_width=8)
        lw, lh = bb[2] - bb[0], bb[3] - bb[1]
        x = (W - lw) // 2
        y = 260
        # 半透明高能标签底框
        draw.rounded_rectangle([x - 36, y - 22, x + lw + 36, y + lh + 26], radius=24, fill=(20, 20, 24, 180), outline=(255, 220, 90, 230), width=4)
        draw.text((x, y), text, font=font, fill=(255, 235, 110, 255), stroke_width=7, stroke_fill=(35, 18, 12, 255))

    elif kind == "title_badge":
        # 开场右上角/顶部轻盈剧集标牌
        font_main = ImageFont.truetype(FONT_PATH, 38)
        font_sub = ImageFont.truetype(FONT_PATH, 26)
        draw.rounded_rectangle([54, 72, 488, 178], radius=22, fill=(24, 20, 18, 175), outline=(245, 210, 130, 200), width=2)
        draw.text((80, 86), "707 动物合租屋 · EP01", font=font_main, fill=(255, 234, 175, 255))
        draw.text((80, 134), "《顶级罐头失窃案》", font=font_sub, fill=(240, 236, 230, 235))

    elif kind == "outro_card":
        # 片尾最后 1.8 秒精致浮层标牌（不遮挡菲姐的绝美斜睨脸）
        font_big = ImageFont.truetype(FONT_PATH, 56)
        font_sm = ImageFont.truetype(FONT_PATH, 32)
        draw.rounded_rectangle([140, 1460, W - 140, 1665], radius=28, fill=(22, 18, 18, 205), outline=(245, 210, 130, 220), width=3)
        t1 = "707 动物合租屋 · EP01"
        t2 = "下集预告：新室友即将拎包入住？"
        b1 = draw.textbbox((0, 0), t1, font=font_big)
        b2 = draw.textbbox((0, 0), t2, font=font_sm)
        draw.text(((W - (b1[2] - b1[0])) // 2, 1490), t1, font=font_big, fill=(255, 232, 162, 255))
        draw.text(((W - (b2[2] - b2[0])) // 2, 1582), t2, font=font_sm, fill=(242, 238, 232, 240))

    img.save(out_png)


def assemble_final_video(timeline: list[dict], master_wav: Path, subtitle_events: list[dict], total_dur: float) -> Path:
    # 1) 无缝拼接全部视频片段
    concat_list = BUILD / "concat_list.txt"
    concat_list.write_text("\n".join(f"file '{s['file']}'" for s in timeline), encoding="utf-8")
    raw_video = BUILD / "video_concat.mp4"
    run([
        "ffmpeg", "-y", "-v", "error",
        "-f", "concat", "-safe", "0", "-i", str(concat_list),
        "-c", "copy",
        str(raw_video),
    ])

    # 2) 生成所有字幕与综艺花字透明 PNG 层
    seg_map = {s["name"]: s for s in timeline}
    overlays = []

    # 开场剧集角标（0.3s - 4.2s）
    p_badge = BUILD / "ov_title_badge.png"
    render_overlay_png(p_badge, "title_badge")
    overlays.append((p_badge, 0.3, 4.2))

    # 综艺感高能花字（紧扣物理打脸、双铁证、肚子咕噜）
    pops = [
        ("ov_pop_lock.png", "防盗锁：我关着呢？", seg_map["S04_balcony_lock"]["t_start"] + 0.1, seg_map["S04_balcony_lock"]["t_end"] - 0.1),
        ("ov_pop_tab.png", "铁证 ①：藏不住的拉环", seg_map["S06_clue_tab"]["t_start"], seg_map["S06_clue_tab"]["t_end"]),
        ("ov_pop_fish.png", "铁证 ②：领巾鱼肉小费", seg_map["S07_clue_fish"]["t_start"], seg_map["S07_clue_fish"]["t_end"]),
        ("ov_pop_growl.png", "肚子：咕噜噜噜——", seg_map["S10b_freeze_shock"]["t_start"] + 0.05, seg_map["S10b_freeze_shock"]["t_end"]),
    ]
    for fname, txt, ts, te in pops:
        p = BUILD / fname
        render_overlay_png(p, "pop", text=txt)
        overlays.append((p, ts, te))

    # 10 句双色人物字幕
    for ev in subtitle_events:
        p = BUILD / f"ov_sub_{ev['id']}.png"
        render_overlay_png(p, "subtitle", text=ev["text"], speaker=ev["speaker"])
        overlays.append((p, ev["t_start"], ev["t_end"]))

    # 片尾剧集卡片（最后 1.75 秒）
    p_outro = BUILD / "ov_outro.png"
    render_overlay_png(p_outro, "outro_card")
    overlays.append((p_outro, max(0.0, total_dur - 1.85), total_dur))

    # 3) 用 FFmpeg 一次性叠加所有 PNG 透明层 + 合入母带音轨，输出终版 1080x1920 高清 MP4
    cmd = ["ffmpeg", "-y", "-v", "error", "-i", str(raw_video), "-i", str(master_wav)]
    for ov_path, _, _ in overlays:
        cmd.extend(["-i", str(ov_path)])

    filter_parts = []
    prev_label = "[0:v]"
    for idx, (_, ts, te) in enumerate(overlays):
        in_idx = idx + 2
        next_label = f"[v{idx}]"
        filter_parts.append(
            f"{prev_label}[{in_idx}:v]overlay=0:0:enable='between(t,{ts:.3f},{te:.3f})'{next_label}"
        )
        prev_label = next_label
    # 片尾最后 0.35s 柔和淡出
    fade_st = max(0.0, total_dur - 0.35)
    filter_parts.append(f"{prev_label}fade=t=out:st={fade_st:.3f}:d=0.35[vout]")

    final_mp4 = FINAL / "707_EP01_canned_fish_60s.mp4"
    cmd.extend([
        "-filter_complex", ";".join(filter_parts),
        "-map", "[vout]",
        "-map", "1:a",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-ar", str(SR),
        "-movflags", "+faststart",
        "-shortest",
        str(final_mp4),
    ])
    print("Rendering final mastered MP4 with", len(overlays), "overlay layers...")
    run(cmd)
    dur = ffprobe_dur(final_mp4)
    size_mb = final_mp4.stat().st_size / 1024 / 1024
    print(f"FINAL MASTER READY: {final_mp4} ({dur:.2f}s, {size_mb:.2f} MB)")
    return final_mp4


if __name__ == "__main__":
    timeline, total_dur = build_video_segments()
    master_wav, sub_events = build_master_audio(timeline, total_dur)
    final_mp4 = assemble_final_video(timeline, master_wav, sub_events, total_dur)
    (FINAL / "edit_timeline.json").write_text(
        json.dumps({"total_duration": round(total_dur, 3), "segments": timeline, "subtitles": sub_events}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
