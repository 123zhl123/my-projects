#!/usr/bin/env python3
"""
《707 动物合租屋》EP01《顶级罐头失窃案》声音工程制作脚本（精修紧凑节奏版）
"""
import asyncio
import json
import math
import subprocess
import wave
from pathlib import Path
import numpy as np
import edge_tts

BASE_DIR = Path("/Users/zhouhongli/my-projects/707-animal-apartment/ep01-canned-fish")
AUDIO_DIR = BASE_DIR / "audio"
LINES_DIR = AUDIO_DIR / "lines"
SFX_DIR = AUDIO_DIR / "sfx"
LINES_DIR.mkdir(parents=True, exist_ok=True)
SFX_DIR.mkdir(parents=True, exist_ok=True)

SR = 44100
VOICE_DOG = "zh-CN-YunxiNeural"
VOICE_CAT = "zh-CN-XiaoxiaoNeural"

DIALOGUE_LINES = [
    {
        "id": "L01_dog_os",
        "speaker": "dog",
        "voice": VOICE_DOG,
        "rate": "+16%",
        "pitch": "-4Hz",
        "text": "稳住！只要我不尴尬，尴尬的就是罐头。",
        "subtitle": "【内心OS】稳住…只要我不尴尬，尴尬的就是罐头",
        "effect": "whisper_os",
    },
    {
        "id": "L02_cat_ask",
        "speaker": "cat",
        "voice": VOICE_CAT,
        "rate": "+4%",
        "pitch": "-10Hz",
        "text": "我茶几上那盒三百八的蓝鳍金枪鱼呢？",
        "subtitle": "我茶几上那盒三百八的蓝鳍金枪鱼呢？",
        "effect": "clean",
    },
    {
        "id": "L03_dog_brag",
        "speaker": "dog",
        "voice": VOICE_DOG,
        "rate": "+22%",
        "pitch": "+6Hz",
        "text": "哎呀菲姐别提了！咱家进大盗了！一只身高八尺的悍匪野猫从阳台破窗而入，我大战三百回合还是没护住！",
        "subtitle": "菲姐别提了！身高八尺的悍匪野猫从阳台破窗而入，我大战三百回合没护住！",
        "effect": "clean",
    },
    {
        "id": "L04_cat_oh",
        "speaker": "cat",
        "voice": VOICE_CAT,
        "rate": "-6%",
        "pitch": "-12Hz",
        "text": "哦？破窗而入？",
        "subtitle": "哦？破窗而入？",
        "effect": "clean",
    },
    {
        "id": "L05_dog_lie",
        "speaker": "dog",
        "voice": VOICE_DOG,
        "rate": "+25%",
        "pitch": "+10Hz",
        "text": "那贼会缩骨功，从门缝挤进来的！临走还报号说他叫，张三！",
        "subtitle": "那贼会缩骨功，从门缝挤进来的！临走还报号说他叫——张三！",
        "effect": "clean",
    },
    {
        "id": "L06_cat_expose",
        "speaker": "cat",
        "voice": VOICE_CAT,
        "rate": "+6%",
        "pitch": "-10Hz",
        "text": "好一个缩骨功张三。偷完鱼把空盒藏你屁股底下，还顺手给你领巾抹块鱼肉当小费？",
        "subtitle": "好一个缩骨功张三——空盒藏你屁股下，还顺手给你领巾抹块鱼肉当小费？",
        "effect": "clean",
    },
    {
        "id": "L07_dog_run",
        "speaker": "dog",
        "voice": VOICE_DOG,
        "rate": "+26%",
        "pitch": "+14Hz",
        "text": "卧槽！这贼竟然嫁祸于我！菲姐你别动，我现在就下楼追凶！",
        "subtitle": "卧槽！这贼竟然嫁祸于我！菲姐你别动，我现在就下楼追凶！",
        "effect": "clean",
    },
    {
        "id": "L08_cat_expired",
        "speaker": "cat",
        "voice": VOICE_CAT,
        "rate": "+2%",
        "pitch": "-10Hz",
        "text": "不用追了。那罐头上周过期了，我本来明天拿去喂流浪狗的。",
        "subtitle": "不用追了。那罐头上周过期了，我本来明天拿去喂流浪狗的。",
        "effect": "clean",
    },
    {
        "id": "L09_dog_toilet",
        "speaker": "dog",
        "voice": VOICE_DOG,
        "rate": "+18%",
        "pitch": "+22Hz",
        "text": "菲姐！厕所卷纸还有吗！",
        "subtitle": "菲姐——！！厕所卷纸还有吗——！！",
        "effect": "distant_hallway",
    },
    {
        "id": "L10_cat_ending",
        "speaker": "cat",
        "voice": VOICE_CAT,
        "rate": "+4%",
        "pitch": "-8Hz",
        "text": "其实没过期，我逗他的。不过，下个月伙食费归我管了。",
        "subtitle": "其实没过期，我逗他的。——不过，下个月伙食费归我管了。",
        "effect": "clean",
    },
]


def save_wav(path: Path, samples: np.ndarray, sr: int = SR):
    samples = np.clip(samples, -0.98, 0.98)
    pcm = (samples * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def ffprobe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        text=True,
    ).strip()
    return float(out)


async def generate_tts_lines():
    manifest = []
    total = 0.0
    for item in DIALOGUE_LINES:
        raw_mp3 = LINES_DIR / f"{item['id']}_raw.mp3"
        final_wav = LINES_DIR / f"{item['id']}.wav"

        for attempt in range(4):
            try:
                comm = edge_tts.Communicate(
                    item["text"],
                    voice=item["voice"],
                    rate=item["rate"],
                    pitch=item["pitch"],
                )
                await comm.save(str(raw_mp3))
                break
            except Exception as exc:
                if attempt == 3:
                    raise
                await asyncio.sleep(1.5 * (attempt + 1))

        af_parts = [
            "silenceremove=start_periods=1:start_silence=0.03:start_threshold=-42dB",
            "areverse,silenceremove=start_periods=1:start_silence=0.04:start_threshold=-42dB,areverse",
        ]
        if item["effect"] == "whisper_os":
            af_parts.append("highpass=f=180,lowpass=f=6500,aecho=0.8:0.7:28:0.20,volume=1.08")
        elif item["effect"] == "distant_hallway":
            af_parts.append("bandpass=f=1600:width_type=h:w=2200,aecho=0.8:0.75:55|110:0.42|0.28,afade=t=out:st=0.45:d=1.3,volume=1.28")
        else:
            af_parts.append("highpass=f=90,equalizer=f=3200:t=q:w=1.2:g=2.5,dynaudnorm=f=100:g=7,volume=1.0")

        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-v",
                "error",
                "-i",
                str(raw_mp3),
                "-af",
                ",".join(af_parts),
                "-ar",
                str(SR),
                "-ac",
                "1",
                str(final_wav),
            ],
            check=True,
        )
        raw_mp3.unlink(missing_ok=True)
        dur = ffprobe_duration(final_wav)
        total += dur
        entry = {**item, "file": str(final_wav), "duration": round(dur, 3)}
        manifest.append(entry)
        print(f"TTS {item['id']:18s} | {dur:5.2f}s | {item['text']}")

    print(f"TOTAL dialogue duration: {total:.2f}s")
    (AUDIO_DIR / "lines_manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return manifest


def pluck_note(freq: float, dur: float, amp: float = 0.35, bright: float = 0.5) -> np.ndarray:
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    sig = np.zeros(n)
    harmonics = [(1, 1.0, 9.5), (2, 0.45 * bright, 15.0), (3, 0.20 * bright, 22.0)]
    for h, w, decay in harmonics:
        sig += w * np.sin(2 * math.pi * freq * h * t) * np.exp(-decay * t)
    attack = np.minimum(1.0, t / 0.008)
    return sig * attack * amp


def upright_bass(freq: float, dur: float, amp: float = 0.42) -> np.ndarray:
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    sig = (
        1.0 * np.sin(2 * math.pi * freq * t) * np.exp(-4.2 * t)
        + 0.40 * np.sin(2 * math.pi * freq * 2 * t) * np.exp(-8.5 * t)
    )
    attack = np.minimum(1.0, t / 0.012)
    return sig * attack * amp


def warm_epiano(freqs: list[float], dur: float, amp: float = 0.16) -> np.ndarray:
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    sig = np.zeros(n)
    for f in freqs:
        sig += (
            np.sin(2 * math.pi * f * t) * np.exp(-3.2 * t)
            + 0.22 * np.sin(2 * math.pi * f * 2 * t) * np.exp(-9.0 * t)
        )
    attack = np.minimum(1.0, t / 0.010)
    return (sig / max(1, len(freqs))) * attack * amp


def brush_hit(dur: float = 0.09, amp: float = 0.05, accent: bool = False) -> np.ndarray:
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    rng = np.random.default_rng(42 if accent else 7)
    noise = rng.standard_normal(n)
    hp = np.diff(noise, prepend=0)
    env = np.exp(-(28.0 if accent else 42.0) * t)
    return hp * env * amp


def midi_to_hz(m: int) -> float:
    return 440.0 * (2.0 ** ((m - 69) / 12.0))


def generate_sitcom_bgm(total_sec: float = 70.0):
    bpm = 122.0
    beat = 60.0 / bpm
    total_n = int(SR * total_sec)
    buf = np.zeros(total_n)

    def add_at(sig: np.ndarray, start_sec: float):
        i0 = int(start_sec * SR)
        if i0 >= total_n:
            return
        i1 = min(total_n, i0 + len(sig))
        buf[i0:i1] += sig[: i1 - i0]

    bars = [
        {"bass": [48, 52, 55, 57], "chord": [60, 64, 67, 69], "mel": [(0.0, 72), (0.5, 76), (1.0, 79), (2.0, 76), (2.5, 74), (3.0, 72)]},
        {"bass": [45, 49, 52, 55], "chord": [57, 61, 64, 67], "mel": [(0.0, 73), (1.0, 76), (1.5, 79), (2.5, 76), (3.5, 73)]},
        {"bass": [50, 53, 57, 55], "chord": [62, 65, 69, 72], "mel": [(0.0, 74), (0.5, 77), (1.0, 81), (2.0, 79), (3.0, 77)]},
        {"bass": [43, 47, 50, 53], "chord": [59, 62, 65, 67], "mel": [(0.0, 74), (1.0, 71), (2.0, 74), (2.5, 77), (3.0, 76)]},
        {"bass": [48, 52, 55, 52], "chord": [60, 64, 67, 71], "mel": [(0.0, 76), (0.5, 79), (1.5, 81), (2.5, 79), (3.0, 76)]},
        {"bass": [40, 44, 47, 50], "chord": [59, 62, 64, 68], "mel": [(0.0, 76), (1.0, 74), (2.0, 71), (3.0, 74)]},
        {"bass": [45, 48, 52, 50], "chord": [60, 64, 69, 72], "mel": [(0.0, 72), (0.5, 76), (1.5, 79), (2.5, 76)]},
        {"bass": [43, 47, 50, 53], "chord": [59, 62, 65, 71], "mel": [(0.0, 74), (1.0, 77), (2.0, 74), (3.0, 71), (3.5, 74)]},
    ]

    bar_idx = 0
    cur_t = 0.0
    while cur_t < total_sec - 1.0:
        b = bars[bar_idx % len(bars)]
        for bi, note in enumerate(b["bass"]):
            add_at(upright_bass(midi_to_hz(note), beat * 0.92, amp=0.32), cur_t + bi * beat)
        chord_hz = [midi_to_hz(n) for n in b["chord"]]
        add_at(warm_epiano(chord_hz, beat * 0.85, amp=0.16), cur_t + 1.0 * beat)
        add_at(warm_epiano(chord_hz, beat * 0.70, amp=0.14), cur_t + 2.5 * beat)
        for offset, note in b["mel"]:
            swing_off = offset + (0.06 if (offset % 1.0) == 0.5 else 0.0)
            add_at(pluck_note(midi_to_hz(note), beat * 0.55, amp=0.17, bright=0.45), cur_t + swing_off * beat)
        add_at(brush_hit(0.08, 0.032, accent=False), cur_t + 1.0 * beat)
        add_at(brush_hit(0.11, 0.048, accent=True), cur_t + 3.0 * beat)
        cur_t += 4.0 * beat
        bar_idx += 1

    peak = np.max(np.abs(buf)) + 1e-9
    buf = buf / peak * 0.72
    raw_out = SFX_DIR / "bgm_sitcom_raw.wav"
    out = SFX_DIR / "bgm_sitcom_loop.wav"
    save_wav(raw_out, buf)
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(raw_out),
            "-af",
            "lowpass=f=2800,highpass=f=65,equalizer=f=240:t=q:w=1.2:g=3.5,aecho=0.8:0.88:35|70:0.18|0.10,volume=0.85",
            "-ar",
            str(SR),
            "-ac",
            "1",
            str(out),
        ],
        check=True,
    )
    raw_out.unlink(missing_ok=True)
    print(f"BGM generated (warm acoustic sitcom): {out} ({total_sec:.1f}s)")


if __name__ == "__main__":
    asyncio.run(generate_tts_lines())
    generate_sitcom_bgm(70.0)
