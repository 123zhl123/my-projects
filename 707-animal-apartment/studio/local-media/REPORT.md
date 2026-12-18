# 事项 12 ｜707 本地图生视频实验

2026-12-17，Apple M6 / 24 GB，系统 Python 3.9.6 专属 venv，FFmpeg 9.1。未发现默认 HF Hub 权重缓存。仅下载公开依赖和模型，未上传素材。无登录、订阅或 API 支出，增量服务费 0 元，电费未测。首次约 01:25 至 02:04:35 下载完成，含 HTTP/2 中断和续传。两份主权重合计 9,727,600,668 字节，另有 pip 轮包约 0.16 GB 和小配置文件，未计协议开销。下载记录在 fetch.log，SHA-256 见 fetch.py，两份均已校验。

## 实现

- [Lightricks 官方模型](https://huggingface.co/Lightricks/LTX-Video) ltxv-2b-0.9.6-distilled-04-25.safetensors，6,340,744,028 字节。[官方采样配置](https://github.com/Lightricks/LTX-Video/blob/main/configs/ltxv-2b-0.9.6-distilled.yaml)和权重内置 8 步时序，随机流匹配，CFG 1，解码时间 0.05、噪声 0.025。自行适配 Diffusers 0.35.2 的 0.9.5 同结构配置，权重严格匹配。未加载提示词增强模型。
- [Google T5 v1.1 XXL](https://huggingface.co/google/t5-v1_1-xxl) 的 spiece.model、config.json 和 [city96 Q5_K_M](https://huggingface.co/city96/t5-v1_1-xxl-encoder-gguf) GGUF 数据 3,386,856,640 字节，模型卡标为 Apache-2.0。CPU 逐层反量化，进程退出后单独启动视频推理。VAE CPU FP32，Transformer MPS BF16。使用原始 PNG 等比缩至 288×512 作为条件，输出 24 fps、无声 H.264 yuv420p，未插帧。每个同名目录保留逐帧 PNG，review.png 为等距七帧。
- [LTXV Open Weights License](https://huggingface.co/Lightricks/LTX-Video/blob/main/LTX-Video-Open-Weights-License-0.X.txt) 另存权重内文 LICENSE-LTX.txt。仅作实验，商用未定，使用前复核第 2 条年营收门槛、附件 A 和分发义务。

## 复现

在本目录执行。已有 .venv 可直接从 source 开始。首次重新建环境用前两行。保留随附的 JSON、spiece.model、提示词和上级输入路径。bash reproduce.sh 可重跑全组，会覆盖同名帧和 MP4。脚本使用 seed 对应各次实验配置，随机计算跨设备可能有细微差异。

```sh
python3 -m venv .venv
.venv/bin/python -m pip install --no-cache-dir --only-binary=:all: -r requirements.txt
source env.sh
python fetch.py
python encode.py S02
python infer.py S02 710 49
python review.py S02-710-49
```

日志为 /usr/bin/time -l 进程实测。文本编码原版 12.81 秒，动作版和 S23 各 14.40 秒，可复用。系统 Python 的 urllib3 报 LibreSSL 兼容警告，下载用系统 curl，推理离线。

## 抽帧与选片

- 707（25 帧，18.74 秒）、708（49 帧，24.63 秒）使用 original.txt，首帧锁定，猫近乎静止。709（22.76 秒）改用 S02.txt，条件噪声 0.15，左侧多出动物，弃用。
- 710 起采用因果时间坐标和 0.05 条件噪声。710（23.01 秒）见 feet.png，每 3 帧检查爪部。约第 12 帧前爪抬起，36–39 帧落下，末段后爪刚抬。毛纹、脸和项圈总体保留，门框有漂移，只适合截单步。711（22.44 秒）向右出画明显，但中段突进、腿部重影。
- S23 712（24.40 秒）蓝巾与金毛保持，狗头和构图偏移，未见可信尾巴离地再接触，不可据此配拍地声。
- 713（23.65 秒）S02 动作候选，见 feet713.png。约 4–20 帧后爪向前，28–48 帧前爪摆出，猫相对门框确实右移，项圈和虎斑延续。末端脸和前爪出框，未见第二次完整落地，左边背景出现新灯，不能当固定机位成片。714（22.72 秒）仅转头，脚基本不动。
- S23 713（22.39 秒）约 16 帧起原尾仍铺在地面，右侧又长出一条竖尾，弃用。

9 条 MP4 均通过 ffprobe 逐帧解码计数（verification.txt）。视频阶段进程峰值 footprint 最高约 13.61 GB，目录共约 9.7 GiB。结论为本机推理可行，尚无满足固定机位完整两步或真实拍地的成片。下一轮优先考虑起始构图给右侧多留行走空间，并保持因果时间坐标，单独对照随机种子。
