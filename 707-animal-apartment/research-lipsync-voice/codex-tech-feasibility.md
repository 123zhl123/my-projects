# 《707 动物合租屋》写实猫狗说中文的工程可行性与 14 秒验证方案

2026-12-18 · Apple M6 / 24 GiB · EP01《顶级罐头失窃案》

**先试两条单角色原声镜头。** 今天已有 Gemini Mac 和 FFmpeg 就能开始。先让菲姐和贤哥分别说一句，再用原片的阳台门锁和鱼肉特写做笑点。若原生中文不准、嘴像在喘气或声音不像角色，**新增一个平台首选火山引擎，先用豆包定下中文表演，再用即梦 OmniHuman 1.5 让宠物按这条声音表演**。这两项需要分别开通。优先拿长吻金毛做 4–5 秒试片，嘴部过关再付费做猫。

本轮遵守只读调研范围。**已测**是本机环境、小张量、网络、媒体规格和文件。**已查**是公开源码、产品文档、模型卡及第三方跑分。**待测**是新镜头、实际普通话发音、音色听感、成片通过率和本机完整推理速度。没有跑大模型、上传素材、试扣费或生成样片。下文工时和验收阈值为制作建议。没有找到同时覆盖同一只写实狸花猫、同一只浅金毛、普通话、逐帧误差和人牙率的独立横评，不能给出可信的“百分之百同步”或模型音质差距百分比。

## 1. 先把两条路线做成同一场测试

### 1.1 共用 14 秒剪辑单

项目根为 `/Users/zhouhongli/my-projects/707-animal-apartment`。根据 [EP01 原台词](../ep01-canned-fish/scripts/build_audio.py) 和 [分镜](../ep01-canned-fish/storyboard-spec.md) 压缩对白，保留破窗谎言与物证，首句就让狗开口。以下按 24 fps 共 336 帧，时间含头尾停顿，允许按实际演出调整无对白镜头。

| 时间 / 帧数 | 画面和声音 | 素材 |
|---|---|---|
| 0–1.50 s / 36 | 急藏罐头，轻金属响，无对白 | `ep01-canned-fish/clips/clip01.mp4` 开头挑一段动作完整的镜头 |
| 1.50–6.50 s / 120 | 贤哥抢话，先急后虚，“菲姐！不是我。那只野猫……破窗而入！” 停在“猫”后，最后四字强装笃定 | 新镜头。参考 `ep01-canned-fish/storyboard-images/05_dog_acting_hurt.png`，若嘴太小就换 `casting-master/04-golden-707-closeup.png` |
| 6.50–7.75 s / 30 | 切完好门锁，轻“咔”，留半拍 | `ep01-canned-fish/build_tmp/S04_balcony_lock.mp4` 取 1.25 秒 |
| 7.75–12.25 s / 108 | 菲姐压低声音，轻哼一下，“哦？破窗而入？那你领巾上……是什么？” “破”略重，尾音收冷 | 新镜头。`casting-master/03-lihua-707-closeup.png` 或 `ep01-canned-fish/storyboard-images/10_cat_high_judge.png`，保证吻部清晰。 |
| 12.25–13.50 s / 30 | 硬切领巾鱼肉，静半拍 | `ep01-canned-fish/build_tmp/S07_clue_fish.mp4` 取 1.25 秒 |
| 13.50–14.00 s / 12 | 贤哥僵住，无词 | 新镜尾反应或 `clips/clip03.mp4` 里眼神闪躲的一瞬 |

四张候选参考图实查均为 936 × 1664 PNG，约 2.4–2.5 MiB，单张适配 9:16。门锁与鱼肉片段已查为无声 H.264、1080 × 1920、24 fps，时长分别为 2.50 和 1.33 秒。剪辑保留两句的完整可见嘴部。试片专门检验“不是、破、猫”的闭合和开合，不拿证物镜头藏失败音节。

### 1.2 A 路线 · 零新账号，已有 Gemini 原生音画

**预算 25–60 分钟，已有账号有视频权限和剩余额度时可立即启动，不新增 Python 包。** 如已限流则时间不可保证。原片 `clip03_prompt.txt` 明写禁止对白并保持闭嘴，因此不直接套旧提示，也不在旧成片上硬贴一条 TTS。

1. **3–5 分钟**。另建 `research-lipsync-voice/pilot-A/`，一次只附一张竖图。打开 Gemini Mac 的视频模式，核对可用时长、模型标识与音频开关。选择账号可用的 6–10 秒，先狗后猫。项目已有 `ep01-canned-fish/scripts/submit_gemini_clip.py` 用于客户端提交，依赖窗口和剪贴板，本轮未执行；手工上传足以验证。
2. **首轮预留 8–20 分钟**。分两次请求，每次一个角色，保留原声、无音乐，每条镜头额外留半秒闭口反应。指令可直接试用下方两个段落。一般先让台词落在镜头中段，剪掉两头空余。
3. **5–15 分钟**。先正常速度听写，再逐帧看嘴。若中文错字，缩句为“不是我！野猫破窗而入！”或“破窗？那你领巾上是什么？” 同一失败镜头最多改两次，避免耗尽额度。若想修语气，先重生这一句，避免配上另一条节奏。若只有跨镜声线问题，可按第 4 节试换声。
4. **8–20 分钟**。按 1.1 同步裁音画，门锁和领巾特写只铺轻环境音。切点放在闭嘴后。新镜若为 720p，以 720 × 1280、24 fps、48 kHz 做验收版，保留各自原始帧率文件用于逐帧检查。

**贤哥指令**

> 单一连续的 9:16 写实镜头，参考图同一只浅奶油金毛，同一条歪着的藏青格纹领巾，同一间 707 客厅。自然窗光，35mm 手持轻推，眼平中近景，嘴无遮挡，头只轻微侧转。它先短促吸气，耳朵后贴，嘴自然闭合后才开口。唯一说话者就是画面里的金毛，用年轻成年男声和清晰普通话逐字说一次“菲姐！不是我。那只野猫……破窗而入！”先抢答，犹豫一下，最后装得特别肯定。每个重读音节带动下颌短促小幅开合，停顿闭嘴，吻部、湿鼻与毛发保持犬科结构，口腔暗，牙齿藏在唇缘内。说完眼神躲开。保留近距离同期人声和极轻房间声。无画外音、旁白、字幕、配乐、喘舌、人嘴、人牙、笑脸拉伸。

**菲姐指令**

> 竖屏 9:16，参考图原来的中华狸花猫，酒红项圈和小铜牌，707 客厅，35mm 眼平近景，几乎固定机位。她正脸略偏向右侧画外的金毛，眼神冷静，胡须根部稳定。唯一说话者就是这只猫。用成熟女中音、标准普通话，带一点不信的轻哼，慢半拍，逐字只说“哦？破窗而入？那你领巾上……是什么？”压低声音，反问像抓到撒谎的熟人。说话时猫下颌随音节小幅清楚开合，停顿和句尾合嘴，口腔暗，不露牙，鼻头不动，克制慢眨眼。同期干净对白，微弱室内底噪。无旁白、字幕、音乐、人唇、人牙或夸张张嘴。

### 1.3 B 路线 · 只新增火山引擎账号，先定表演再驱动画面

**追求可复用声线和台词准确度优先选这条。** 预计有权限后 35–75 分钟，首次接入另预留 20–60 分钟，实名、审核或排队可能跨天。按官网价估视频首轮约 9.5 元，做三轮约 28.5 元，建议先给 30 元视频预算。按实际生成秒数计，另考虑计费取整、首尾留白、语音与存储。并发 1，官方标称 720p / 1080p 的耗时约为片长的 23 / 27 倍，9.5 秒合计约 3.6 / 4.3 分钟，排队另算。[规格、价格及局限](https://docs.volcengine.com/docs/jimeng-ai/product-introduction?lang=zh)

1. **账号与材料**。国内站[注册需 +86 短信](https://docs.volcengine.com/docs/account-related/account-registration-process?lang=zh)，[多数服务需实名](https://docs.volcengine.com/docs/account-related/basic-introduction?lang=zh)。分别申请豆包语音合成及“即梦 AI → OmniHuman1.5”，先看个人账号能否开通后者。未登录核对本账号，无企业白名单保证。消费版即梦会员与开放平台权限分开。用官方控制台和 API Explorer 可免本地 SDK；若产品不能直接上传，使用同一云账号下 TOS 私有桶和限时可读签名链接，覆盖排队时长，不公开角色资产或密钥。
2. **10–20 分钟配音**。先选系统音色，无需克隆。以[音色表](https://docs.volcengine.com/docs/doubao-voice/tone-list-3?lang=zh)中支持指令的 `zh_female_gaolengyujie_uranus_bigtts` 和 `zh_male_ruyaqingnian_uranus_bigtts` 试音，男声备选 `zh_male_lanyinmianbao_uranus_bigtts`。它们是候选，未在本机试听。按[豆包 2.0 接口](https://docs.volcengine.com/docs/doubao-voice/unidirectional-streaming-text-to-speech-websocket?lang=zh)选 `X-Api-Resource-Id=seed-tts-2.0`，在 `req_params.speaker` 固定音色，台词放 `req_params.text`，按接口要求在 `additions` 的序列化 JSON 放 `context_texts`。菲姐用“压低音量，笑意很轻，第二个问句后停半拍，末尾冷下来”，贤哥用“第一句急着辩白，中间卡一下，最后故作镇定”。每角三条，保存声音 ID、文本、指令和原 WAV。复刻音色的指令支持有区别。若有 3.0 权限，另做第 3 节标签版，听后取胜者。
3. **5 分钟定时**。先把最自然的音轨定为母带，每条仅一人，不带音乐、音效和另一个人声，起止留约 0.2 秒。台词超时先重演或调剪辑长度。保留原采样率母版，送模用兼容格式，最后工程统一 48 kHz。若系统音色都太像播报，直接录获授权的演员本人这两句送模，连同气口保留，无需另开声音平台。
4. **5–20 分钟生成**。按[视频生成与查询接口](https://docs.volcengine.com/docs/jimeng-ai/call-step3-video-generation-1?lang=zh)用 `visual.volcengineapi.com`，`Version=2022-08-31`，签名请求 `CVSubmitTask`，下方为狗镜示意。单主体无需 mask，指定多主体才需先检测。输入图小于 5 MB、每边小于 4096，音频小于 60 秒，优选 15 秒内。先测狗，过关再做猫。取 `data.task_id`，`CVGetResult` 传同一 `req_key` 与 `task_id`。先验 `code=10000`，再看 `data.status`，完成后在一小时内取回 `video_url`。其他版本的 Explorer 操作名不要和这组参数混用。

```json
{
  "req_key": "jimeng_realman_avatar_picture_omni15_v2",
  "image_url": "<可在有效期内读取的单狗图片 URL>",
  "audio_url": "<定稿的贤哥独白 URL>",
  "output_resolution": 1080,
  "pe_fast_mode": false,
  "prompt": "耳朵略向后贴，抬起右爪又放下，心虚瞟向阳台。说话时下颌随音节微张，停顿闭嘴，口腔暗且不露牙，鼻头与吻部比例稳定。镜头缓慢轻推。"
}
```

5. **10–25 分钟复核剪辑**。如 720p 预试，文档建议 `pe_fast_mode=true`，会牺牲部分效果。1080p 重抽不能假定与预试相同。只在确认时轴一致后回贴干声母带，若视频已有同一条音轨就保留，严禁双轨叠声。缩短到 4–5 秒，安排耳朵、视线或爪子的一处动作，配两条物证镜头避免连续站桩。通过第 6 节才进入正式生产。

## 2. 开放权重中文配音在这台 Mac 上能做什么

**本地优先顺序**。要验证情绪解耦，先试 IndexTTS 2。要快速验证 Apple 原生预设声线，先试 MLX Qwen3-TTS 1.7B CustomVoice。要长期培养自有角色，再比较 CosyVoice 3 和 GPT-SoVITS v4。只做本次 14 秒样片，不建议把大半天花在配环境上。

下表“GB”是本机从 Hugging Face 仓库 `/api/models/<模型>/tree/main?recursive=true` 读到的文件字节近似值，按十进制，主要加总大于 10 MB 的文件，区分整仓与选用权重。数值含某些冗余变体，不含所有外部编码器、Python 依赖、内存副本和缓存。**能装进磁盘、源码里有 MPS 分支、已在 Mac 完整跑通是三层不同证据。**

| 模型与磁盘 | 对这场戏有用的控制 | Apple Silicon 证据、坑和速度 |
|---|---|---|
| [IndexTTS 2](https://github.com/index-tts/index-tts) · [5.89 GB](https://huggingface.co/IndexTeam/IndexTTS-2/tree/main)，其中 GPT 3.49、情绪 Qwen 1.19、S2Mel 1.20，另有语义编码器等 | 可分开给角色音色、情绪参考音、情绪文本或 8 维向量。顺序是欢喜、愤怒、悲伤、害怕、厌恶、低落、惊讶、平静。先给狗恐惧与惊讶混合，给猫低强度厌恶与平静。嘲讽、心虚和气口用真人情绪参考更直接。公开版 README 标明精确时长功能尚未启用 | [原生 MPS 分支禁用 FP16](https://github.com/index-tts/index-tts/blob/main/indextts/infer_v2.py#L75-L77)。Mac 可试，单句串行。M4 第三方约 0.1× 实时，5 秒台词约 50 秒暖推，基准未分清该项设备。当前 [pyproject](https://github.com/index-tts/index-tts/blob/main/pyproject.toml) 要 Python 3.10–3.11，Mac 用 wetext，勿照搬包含 CUDA 加速包的 all-extras。当前主干另有 2.5，明确加载 2 代与对应目录。查看[专属许可](https://github.com/bilibili/index-tts/blob/main/LICENSE) |
| [CosyVoice 2](https://huggingface.co/FunAudioLLM/CosyVoice2-0.5B/tree/main) · 4.85 GB 整仓，Apache-2.0 | 参考声 + 对应文字克隆，`inference_instruct2` 控制风格，[示例](https://github.com/FunAudioLLM/CosyVoice/blob/main/example.py)有笑声标记和方言。可试半句停顿后强撑。各版标签不能混用 | [官方设备判断](https://github.com/FunAudioLLM/CosyVoice/blob/main/cosyvoice/cli/model.py)为 CUDA 或 CPU。[社区 M4 Pro 48 GB](https://github.com/BreetyGreen/cosyvoice2-mac) 适配称十几字几秒，未给同条件 RTF。24 GB 跑短句有希望，不能等同原生 MPS。注意 Matcha-TTS 子模块、ONNX Runtime 与文本前端 |
| [Fun-CosyVoice 3 0.5B-2512](https://huggingface.co/FunAudioLLM/Fun-CosyVoice3-0.5B-2512/tree/main) · 9.74 GB 整仓，含两套 LLM、ONNX 变体，Apache-2.0 | 克隆、自然语言指令、速度或方言控制。用完整提示前缀和结束标记，参考音决定情绪底色。冷笑、叹气逐句验收 | [第三方 M4 24 GB](https://github.com/MrXsc/Cosyvoice3-mac) 给出 9.5 秒中文、FP32，torch 2.3.1 CPU 37 秒，改 MPS 40 秒，2.6 MPS 50 秒。原版走 CPU。移植涉及 float64 的 F0 计算回 CPU，纯 MPS 未必快。旧环境需 conda-forge 的 pynini |
| [Fish Speech 1.5](https://huggingface.co/fishaudio/fish-speech-1.5) · 1.46 GB | 参考音和逐字稿引导音色、语速和情绪，适宜多录几个情绪版本。勿套后代 S1 的表演标签 | [v1.5.1 WebUI](https://github.com/fishaudio/fish-speech/blob/v1.5.1/tools/run_webui.py) 有 MPS 选择。M4 第三方 CPU 0.34×、MPS 0.31×，5 秒约 15–16 秒。固定历史 tag、对应 Firefly codec，别混用新主干 |
| [OpenAudio S1 / S1-mini](https://huggingface.co/fishaudio/s1-mini) · 完整 4B 为专有，开放的是 0.5B 蒸馏版，模型与 codec 约 3.61 GB | 卡片明确列 `(guilty)`、`(nervous)`、`(scornful)`、`(chuckling)`、`(sighing)`、`(panting)`，很适合这段戏。标签有英语拼写，不代表汉语句中必然自然 | 本次元数据为 gated=auto，需 HF 登录同意访问，旧 1.5 环境不能证明 S1-mini 的解码器可在 MPS 全程跑。未核得可复核的对应 Mac RTF。两款 Fish 开放权重卡均标 CC-BY-NC-SA 4.0，商用流程先核许可 |
| [F5-TTS v1 Base](https://huggingface.co/SWivid/F5-TTS/tree/main) · 取单份 1.35 GB，另加声码器；多版本全仓 6.74 GB | 中文参考音 + 准确逐字稿，按角色和情绪分段换参考。自带速度控制，缺少独立定点“冷笑、心虚”开关。手填参考文字可少装自动转录模型 | [官方 Apple 说明](https://github.com/SWivid/F5-TTS)和社区运行证据。M4 原 PyTorch 基准 ≤0.1×，5 秒可能 ≥50 秒。独立 [f5-tts-mlx](https://github.com/lucasnewman/f5-tts-mlx) 的权重和实现需匹配，不能移植该速度结论。官方预训练权重 CC-BY-NC |
| [Spark-TTS 0.5B](https://huggingface.co/SparkAudio/Spark-TTS-0.5B) · 3.94 GB，[MLX bf16](https://huggingface.co/mlx-community/Spark-TTS-0.5B-bf16)约 2.90 GB | 克隆或按[性别、音高、语速](https://github.com/SparkAudio/Spark-TTS/blob/main/cli/SparkTTS.py)设计。三项属性很难单独导出“刚编完谎”的表演，多依赖参考 | [官方 CLI 选择 MPS](https://github.com/SparkAudio/Spark-TTS/blob/main/cli/inference.py#L73-L76)，另有 mlx-audio 实现，24 GB 是合理短句候选。必须连 BiCodec 和 wav2vec2 一起备齐，未核得同机 RTF。代码与权重许可有差异，HF 两种权重卡标 CC-BY-NC-SA |
| [GPT-SoVITS v3 / v4](https://github.com/RVC-Boss/GPT-SoVITS) · [仓库](https://huggingface.co/lj1995/GPT-SoVITS/tree/main)共约 6.89 GB 多代混放，v3 约 0.155 + 0.769 + 0.450 GB，v4 约 0.155 + 0.769 + 0.058 GB，另加中文 HuBERT、RoBERTa 共约 0.84 GB | 短参考和逐字稿、按角色情绪库切换，可少量训练。v3 24 kHz，v4 原生 48 kHz，针对 v3 金属感改进。细情绪靠参考演绎或训练，优先 v4 | 有 macOS 安装说明，`install.sh --device MPS` 选项不能证明 [运行配置](https://github.com/RVC-Boss/GPT-SoVITS/blob/main/config.py) 的所有路径用 Metal。先短句 CPU/FP32，再确认设备与声码器。未找到可复核的 v3/v4 在 24 GB Mac 的统一 RTF，勿套 v2 或 4090 跑分 |
| [mlx-audio](https://github.com/Blaizzy/mlx-audio) + [Qwen3-TTS 1.7B CustomVoice 4bit](https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-4bit) · 2.31 GB 含 tokenizer，Apache-2.0 | Apple 原生框架。CustomVoice 固定 speaker 和 `instruct`，VoiceDesign 用文字设声，Base 用音频和逐字稿克隆。[三种入口](https://github.com/Blaizzy/mlx-audio/blob/main/mlx_audio/tts/models/qwen3_tts/README.md)不可互换 | [当前主干要求 Python ≥3.11](https://github.com/Blaizzy/mlx-audio/blob/main/pyproject.toml)。本机未装，24 GB 下适合先试单模型。未拿到相同量化版、相同指令的可靠 RTF。MLX 有专门的转换和模型代码，不会自动加速其他 torch 仓库 |

速度来源为[社区 M4 16 GB 统一基准的 Mac 段](https://github.com/5uck1ess/tts-bench/blob/master/docs/results.md)，另列的 CosyVoice 来自不同社区项目。RTFx 表示生成音频秒数除以耗时，RTF 是倒数。M4 数据只作排期参考，语言、参考长度、版本、冷启动和热启动都可能不同。没有用别的芯片代表 M6 实测。

**后续本地试验方式**。独立目录安装 Python 3.11，例如未来允许安装时用 Homebrew 的 `python@3.11` 和 `python3.11 -m venv .venv-mlx`，环境内装 `mlx-audio`、`soundfile`。另为 IndexTTS 2 装 `uv`，独立克隆仓库后锁定版本，用 `uv sync --extra webui` 选择基础依赖和 WebUI，排除 DeepSpeed、FlashAttention 与 CUDA 专用 extra。若走历史版本的 CosyVoice，先读该版本 [requirements](https://github.com/FunAudioLLM/CosyVoice/blob/main/requirements.txt)，当前主干用 wetext，旧版 WeTextProcessing 若带出 OpenFst/pynini 编译问题用独立 conda-forge 环境，避免在系统 Python 硬编。MPS 算子缺失时可在进程启动前设 `PYTORCH_ENABLE_MPS_FALLBACK=1` 作诊断，显式 CUDA 调用、float64 或定制算子仍要改代码。每次只加载一个模型，先测 5 秒，记录载入时间、三次暖推中位数、峰值内存、交换内存变化和错字，再决定是否批跑。

**参考音**。每角由本人或有授权演员用同一麦克风单独录 6–10 秒清晰自然说话，再录一条轻蔑短笑和一条慌张转嘴硬的表演参考，逐字转写，留吸气，去混响、音乐和重叠人声。Index 分开喂音色与情绪，其余模型按各自入口选参考。现有 `studio/lab/audition` 虽有音频，身份、权利和干净程度未核实，不默认用来克隆。卡片许可是筛选信息，发布前逐项核对权重、声音授权和平台条款。

## 3. 云端中文情绪、账号和试用门槛

| 服务 | 可用的表演控制与差距 | 开通与费用 |
|---|---|---|
| [MiniMax Audio](https://platform.minimaxi.com/audio/doc/landing-page.html) / 海螺 | [Speech-02](https://www.minimax.io/news/speech-02-series) 有音色、速度与离散情绪，[Speech 2.5](https://www.minimax.io/news/minimax-speech-25) 是确实发布过的升级版。当前 [T2A HTTP](https://platform.minimax.io/docs/api-reference/speech-t2a-http) 所列有 02、2.6、2.8，不要自行构造 `speech-2.5-hd`。该页将 `(chuckle)`、`(sighs)`、`(breath)` 等限定在 2.8 HD/Turbo，不能回填给 02。用现有系统音色先选中文语气 | 网页可看示例，API 按量、需平台密钥。国内站、海外站和消费端会员分开核对。公开文档未确认国内所有入口是否强制 +86、实名或新用户可用免费 TTS 次数，按需登录付费准备，不承诺免注册 |
| [豆包语音 / 火山引擎](https://docs.volcengine.com/docs/doubao-voice/billing-overview?lang=zh) | 2.0 选支持指令的系统音色。3.0 更适合定点“冷笑、慌张”，见下方。和 OmniHuman 共用云账号，声音制作到宠物驱动的接入成本最低 | +86、预备实名、控制台建应用并手动领试用。文档列 2.0 和 3.0 各 2 万字符、半年，以账户资格为准，转正式版可能终止试用。视频单独按秒付费 |
| [ElevenLabs v3](https://elevenlabs.io/docs/help-center/product/core-capabilities/text-to-speech/what-is-eleven-v3-alpha) | 多语含中文，[方括号表演标签](https://elevenlabs.io/docs/help-center/product/core-capabilities/text-to-speech/how-do-audio-tags-work-with-eleven-v3-and-v4) 适合冷笑、叹气、反讽。中文口音、专名和很短台词的稳定性需盲听。Voice Changer 是另一种产品 | [邮箱验证](https://elevenlabs.io/docs/overview/administration/account)，基础流程没列中国手机号或中国实名。网页 Playground 可试听，[价格页](https://elevenlabs.io/pricing)列 Free 10,000 credits，含商用授权的 Starter 页面报价 US$6/月。API 与创作端分别核价，克隆需符合授权与验证要求 |
| [百炼 CosyVoice](https://help.aliyun.com/zh/model-studio/multimodal-timbre-list) | 部分 v3 Flash 系统音色如龙安洋支持规定格式 `你说话的情感是fearful。`，不能假定自由导演词都有效。v3.5 侧重设计/复刻，[系统音色表](https://help.aliyun.com/zh/model-studio/cosyvoice-voice-list)列 3.5 无系统音色 | [手机号收短信](https://help.aliyun.com/zh/account/step-1-register-an-alibaba-cloud-account)，未确认仅限 +86。[百炼须实名](https://help.aliyun.com/zh/model-studio/new-free-quota)。控制台试听、DashScope API。[北京区按万字符](https://help.aliyun.com/zh/model-studio/model-pricing) v3 Flash/Plus 1/2 元，无该项免费量；v3.5 Flash/Plus 0.8/1.5 元，符合条件各 1 万字符，另核复刻费 |

**优先加测豆包 3.0**。[3.0 HTTP](https://docs.volcengine.com/docs/doubao-voice/seed-tts-3-0-http-streaming?lang=zh) 用自己的 voice ID，[例如知性女声、开朗弟弟](https://docs.volcengine.com/docs/doubao-voice/voice-list-3-0-1?lang=zh)，不能沿用 2.0 的 ID。试 `[sarcastic]哦？破窗而入？那你领巾上……是什么？` 和 `[nervous]菲姐！不是我。那只野猫……破窗而入！`。另做一条开头 `[sighs]` 版。按[标签清单](https://docs.volcengine.com/docs/doubao-voice/audio-emotion-tag-inline-best-practices?lang=zh)使用半角方括号，单向流式且 fidelity_boost 关闭时标签范围较广。先一次只改一个变量。

**实际差距如何判**。云端优势主要在可选音色、现成中文指令、复现同一声音和多轮试错的时间。本地 Index 有独立情绪参考，演员示范好时可能比通用预设更贴角色。当前没有同句同角色盲听数据，不能宣称云端全面领先。拿两句各三条，响度统一、隐藏来源，分别评“谁在撒谎听得出吗、冷笑是否抢戏、是否逐字正确、两句像不像同一个角色”四项，先否决错字，再比可用条数和每条成本。

## 4. 动物嘴型，哪些技术路径有证据

### 4.1 开源代码排查

人类关键点、脸框检测和动物训练数据是三个独立问题。以下是默认管线的风险，未经本项目图片实际推理，不能说每一张猫狗图都会报错。就算误检到一张脸，模型也可能把犬鼻当成人嘴、把唇缘画成白牙。下表项目均不建议作为本次直出工具。

| 管线 | 源码中的必要条件 | 对写实猫狗的判断 |
|---|---|---|
| LatentSync | [InsightFace 检测和 106 点](https://github.com/bytedance/LatentSync/blob/main/latentsync/utils/face_detector.py)，[预处理](https://github.com/bytedance/LatentSync/blob/main/latentsync/utils/image_processor.py#L50-L61) 无框抛错且检测不支持 CPU | 高概率卡在定位或对齐。手框也没有解决鼻唇仿射坐标和人类嘴部生成先验 |
| MuseTalk 1.5 | [预处理](https://github.com/TMElyralab/MuseTalk/blob/main/musetalk/utils/preprocessing.py#L53-L78) 用人体姿态结果 `keypoints[0][23:91]` 提取 68 点，并配合 FaceAlignment 确定下半脸 | 猫狗很难得到有效的人体和唇面点位。bbox_shift 只调裁切，不能改变口腔结构 |
| LivePortrait Animals | [官方首版](https://github.com/KlingAIResearch/LivePortrait/blob/main/assets/docs/changelog/2024-08-02.md) 用约 23 万帧动物数据，主要是猫狗，[v1.1](https://github.com/KlingAIResearch/LivePortrait/blob/main/assets/docs/changelog/2025-01-01.md) 改进犬嘴和鼻识别。[动物推理](https://github.com/KlingAIResearch/LivePortrait/blob/main/src/live_portrait_pipeline_animal.py#L84-L125) 接动作模板或视频，音轨到末端才合入 | **真实猫狗也能迁移表情**，不限卡通。真人按目标声轨对演、迁移动作可近似节拍，但没有音频到音素再到犬吻的映射。更关键的是[官方 Mac 安装说明](https://github.com/KlingAIResearch/LivePortrait#installation)明确 X-Pose 不支持 macOS，官方动物模式不可直接用。别把人类模式的 MPS 支持套过来 |
| Hallo2 / Hallo3 | [Hallo2](https://github.com/fudan-generative-vision/hallo2/blob/main/hallo/datasets/image_processor.py) 有 FaceAnalysis、面部及唇区 mask。[Hallo3](https://github.com/fudan-generative-vision/hallo3) 列出 InsightFace 与 MediaPipe Face Landmarker，公开测试 GPU 为 H100 | 有音频驱动，但依赖人像分析链路。没有可靠的犬猫网格、动物专用权重或 M6 本地运行证据 |
| Sonic | [sonic.py](https://github.com/jixiaozhong/Sonic/blob/main/sonic.py#L197-L255) 用 `yoloface_v5m.pt`、AlignImage 取最大人脸，[demo](https://github.com/jixiaozhong/Sonic/blob/main/demo.py) 按框裁剪 | 风险在检测和人像训练域。无须声称它强制用 68 点，已有前置人脸框风险就足够排除 |
| SadTalker | [预处理](https://github.com/OpenTalker/SadTalker/blob/main/src/utils/preprocess.py) 先检测和取 landmarks，再按人脸 3DMM 重建 | 猫狗没有兼容的人类 3D 形状和表情系数。即使绕过检测，也容易变成人脸下巴 |
| Wav2Lip | [推理脚本](https://github.com/Rudrabha/Wav2Lip/blob/master/inference.py#L68-L122) 默认人脸检测，漏检抛异常。`--box` 能跳过自动框选，未强制传 68 点 | 固定框不能跟踪移动犬吻，更没有改变生成人类下半脸的训练目标。不可作为无牙保证 |

### 4.2 原生音画与云端驱动

| 路线 | 证据及边界 | 707 的用法与门槛 |
|---|---|---|
| Gemini Omni / Veo | [Gemini 应用帮助](https://support.google.com/gemini/answer/16126339?hl=zh-Hans)当前写 Omni 1.2 Flash，普通时长 3–10 秒，Ultra 可到 15 秒，能同步生成音频，参考竖图会沿用比例。[Veo 3.1 云 API](https://docs.cloud.google.com/gemini/platform/models/veo/3-1-generate) 另列 4/6/8 秒及英文提示，不等于普通话对白必然失败。10 秒文件不能反推后端 | [Omni 官方演示](https://deepmind.google/models/gemini-omni/)显示可迁移动作与对白，[Veo 3 早期创作者中文试验](https://www.youtube.com/watch?v=iym4ZoJzi90)报告过语言错、无声。都没有证明当前 Mac 客户端稳定做到写实猫狗中文逐音同步。**口型**可能随整体韵律动但小音节漏开合，**自然度**重点排查人牙及喘舌，**吐字**逐字听写，均待本案验证。现有账号先试，不预设可上传独立音轨或锁定 voice ID |
| 即梦 OmniHuman 1.5 | [研究演示](https://omnihuman-lab.github.io/v1_5/)及[火山产品文档](https://docs.volcengine.com/docs/jimeng-ai/product-introduction?lang=zh)明确图片、声音、可选动作指令、宠物及指定主体。官方提示小脸可能不动嘴，极端姿势、反复出入画或超过 15 秒会劣化 | **宠物支持证据最直接**。按单张图重生成表演，会改动全画面，不能精确保留旧片每一帧。短中近景加轻推比头部证件照更合适。[即梦前台](https://jimeng.jianying.com/ai-tool/home/member)可抖音或手机号登录，积分、模型版本和 API 开通分开 |
| 即梦动作模仿 / 普通对口型 | [教程中心](https://jimeng.jianying.com/tutorials) 将 DreamActor M1 动作模仿与 OmniHuman 数字人分列。动作模仿以运动参考为主；通用“对口型”的文字并不构成所有入口都支持宠物的证据 | 适合动作参考，缺少直接的逐音同步保证。只有入口明确可用宠物图与指定音轨才纳入 B |
| 可灵独立对口型 | [2024 年功能上线报道](https://finance.sina.com.cn/tech/digi/2024-10-03/doc-incrhhzt2333017.shtml)列出真实、2D、3D 人物，排除动物。旧版二手证据，不能外推至每个新版本 | 新版对既有宠物视频替换对白未核得更强保证。国内前台要有账户、积分或套餐，具体登录和实名限制未从当前站点核实 |
| 可灵 2.6 / 3.0 | 快手官方[2.6 音画同出](https://ir.kuaishou.com/zh-hans/news-releases/news-release-details/keling26moxingtuichuyinhuatongchunengli/)和[3.0 多角色及中文方言](https://ir.kuaishou.com/zh-hans/news-releases/news-release-details/keling30xiliemoxingquanmianshangxian/)属于原生生成 | 能探索有运镜和动作的说话镜头。没有同等证据证明猫狗具有人物级准确率，角色音色可控也不等于现成视频精准改嘴 |
| Seedance 2.0 | [官方指南](https://docs.volcengine.com/docs/ark/seedance-2-0-prompt-guide?lang=zh&redirect=1)支持图片、视频、音频参考，可参考音色与对话 | 可用宠物定妆图、动作镜和独立台词作全能参考，适合比站桩更复杂的场面。输出可重构时间、环境和音轨，需要再验。走火山方舟另开模型权限和计费，或看即梦消费端权益 |
| Hedra Character-3 | [产品样例目录](https://www.hedra.com/video-models/hedra-character-3/avatar)列猫播客、熊和狐狸，能用静图和音轨驱动。此次直读不稳定，只核到索引中的官方展示描述，未逐帧复测 | 可以试拟人宠物特写，挑选展示和真实长吻无牙是两种证据。[Play 与 API 钱包独立](https://www.hedra.com/pricing)，需海外服务账号，确认旧版模型仍可选择后再买 |
| Sync Labs | [官方 FAQ](https://sync.so/docs/models/lipsync)明确现有模型不支持动物及非类人脸 | 即使有预算也排除。普通话支持对人类有效，无法解决物种限制 |
| HeyGen Avatar IV | [官方指南](https://help.heygen.com/en/articles/11269603-heygen-avatar-iv-complete-guide)明确照片转视频可用狗等非人类角色。[免费档说明](https://help.heygen.com/en/articles/10034438-how-to-get-started-with-photo-avatars)按地区给 1–3 条、单条至多 1 分钟、720p | 需账号，可做海外备选。选择照片转视频并明确 IV 引擎，避免把常规数字人或翻译功能当宠物功能。单照片近景易像头像播报，重点看犬嘴、眼神和身体协同。未核得写实猫狗中文嘴型误差统计 |

### 4.3 Gemini 先出原声，再换固定角色音色

**可做，有两个前提**。原始口型和原始普通话已经过关，且每个镜头有干净单人声。若原始台词错、无嘴动或演技平，直接换声会继承问题。换声仅替换音轨时能保留视频帧和 PTS，但无法保证每一次辅音闭合、吸气、时长和新音色都 100% 相同。

- [RVC](https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI) 适合长期自有角色。每人准备约 10 分钟以上干净获授权录音，训练专属模型与检索索引。训练、音高和分段调参成本高，今天没有已验角色模型就跳过。
- [Seed-VC](https://github.com/Plachtaa/seed-vc) 支持 1–30 秒参考，建议当前项目取 6–10 秒，Mac M 系列有 Python 3.10 和 `requirements-mac.txt`。先离线短句、`--length-adjust 1.0`，避免刻意改时长。首次装依赖和拉取权重另排时间，未在 M6 验证。若需要保留表演，避免强改韵律和口音。
- [ElevenLabs Voice Changer](https://elevenlabs.io/docs/eleven-creative/playground/voice-changer) 原 STS，目标是保留时间、情绪和表达。固定角色 voice ID，先关闭额外节奏改写，单角色上传。它与 v3 文生语音分开，不应把原句转文字再 TTS 当成等时换声。

**回贴步骤**。保留原对白与未处理的环境底。按每句独立导出，保留头尾静音，尽量用无音乐原声；若环境声与对白混合，先分离干声并复听齿音与呼吸，分离有损时宁愿重生。比较源、目标两轨首音、重音和尾音，将固定偏差平移，主要是首尾空白时只补裁空白。确属均匀伸缩且偏差 ≤2% 时用 FFmpeg `atempo=新有声长度/原有声长度`，再验局部。中间漂移按停顿拆段，仍偏差大就弃换声。单独替换音频可用 `-map 0:v:0 -map 1:a:0 -c:v copy`，先保证起点和时长，不能靠 `-shortest` 掩盖尾字丢失。禁止原声与换声叠出重影。

## 5. 本机只读核查

| 项目 | 检查结果 |
|---|---|
| 机器 | `sysctl` 为 Apple M6、25,769,803,776 字节即 24 GiB 统一内存。macOS 27.3。`df -h` 显示可用 803 GiB。统一内存由图形、模型与系统共享 |
| 工具 | `/opt/homebrew/bin/brew`、FFmpeg 9.1、ffprobe、git、Gemini.app、Chrome.app 均在。当前 zsh 的 `python3` 是 `/usr/bin/python3` 3.9.6。`uv`、`conda` 均未在 PATH 或所查常见目录发现，和背景信息有出入。未查到另一个可直接调用的 3.11，不能排除其他 GUI 自带解释器 |
| Python | 项目 `.venv`、`studio/local-media/.venv`、`studio/lab/sound-env` 均为 3.9.6，均有 NumPy 2.0.2。第一个有 edge-tts 7.4.2，第二个有 torch 2.8.0 与 transformers 4.55.4，第三个有 sherpa_onnx 2.0.4、soundfile 0.13.1。上述环境及系统解释器未检出 mlx 或 mlx-audio |
| 加速 | 用 `studio/local-media/.venv/bin/python -B` 读出 `torch.backends.mps.is_built()` 与 `is_available()` 都为 True，在 MPS 计算 2×3 回传 6.0。只证明基本运算可用，未测试各 TTS 的完整算子、内存或语速 |
| 网络 | 本机会话 curl 轻量 GET 最终 HTTP 200。[HF 模型元数据](https://huggingface.co/api/models/IndexTeam/IndexTTS-2)约 0.88 秒、[ModelScope 首页](https://modelscope.cn)约 0.64 秒、[GitHub](https://github.com)约 1.33 秒、[原始 README](https://raw.githubusercontent.com/index-tts/index-tts/main/README.md)约 0.62 秒。另读 HF 文件树与源码。未下载大权重，不能据此保证 LFS/Xet/CDN 大文件或需要授权的仓库可用 |
| 自动化 | web-access 前置检查报 Chrome 的 DevToolsActivePort 读取 EPERM，未换浏览器、改设置或核实任何登录权益。公开文档和源码访问正常。两条主路线均可手工操作，不依赖 Chrome 自动化 |

## 6. 验收、复查与止损

以下为本片验收建议，暂无标准化猫狗中文视素评分。**静音能看出角色在说话，闭眼能听出一个在编、一个在拆穿**，然后才评同步。

1. **视觉硬门槛**。100% 放大和 0.25× 回放，逐帧排查整排白牙、人唇、舌头弹出、双下巴、毛发沸腾、鼻头变形或嘴跑到鼻子上。任一明显异常淘汰对应镜头。优先改成微侧、幅度更小、闭嘴停顿清楚、暗口腔，仍失败换模型。只让下颌随语流轻动，保留犬吻、猫须垫和头部轮廓。
2. **听感硬门槛**。两人分开盲听，写出词和情绪。两句不得有吞关键字、错字、重复、突发口音或画外人抢声。狗“野猫”后停顿再装镇定，猫“哦”有怀疑、尾句收冷，配乐不能盖住气口。首轮不加音乐。
3. **同步门槛**。逐句记录首发音、闭合到张开的“破 / 不 / 猫”、停顿、末字回闭至少四个观察点。24 fps 一帧约 41.7 ms。建议重读开合偏差尽量 ≤2 帧，连续多个点超 3 帧或停顿仍循环喘嘴则返工。爆破前的预闭合可能领先声音，比较开合转折与爆破释放，不能用波峰一一硬配。先以母语听者主观可感错位作复核，不用人类 SyncNet 得分替代解剖和逐帧检查。
4. **止损**。同一路线狗嘴两次出现明显人牙就先换角度或切到 B，不继续批量生成。B 的同一素材若仍失败，试另一张 3/4 方向清晰近景、弱动作提示或不填 prompt。仍失败则记录未通过，不把静止闭嘴配音当作验收通过。

### 可复用的 FFmpeg 检查

下列滤镜已在原 `clip03.mp4` 上用空输出验证可执行，未写任何视频。后续仅在新的样片目录运行，`take.mp4` 换成下载的带原声新镜，`0.25` 和 `4.5` 换成实际选取的入点与长度。波形版仅用于人工定位，逐帧量角时回看原分辨率视频。`S04`、`S07` 原文件没有音轨，需要另铺同长度的环境声。

```sh
ffprobe -v error -show_entries stream=codec_name,start_time,duration,r_frame_rate,width,height,sample_rate -of compact take.mp4

ffmpeg -n -ss 0.25 -i take.mp4 -t 4.5 -map 0:v:0 -map 0:a:0 \
  -vf 'fps=24,scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,setsar=1' \
  -ar 48000 -ac 2 -c:v libx264 -crf 16 -c:a pcm_s16le take-cut.mov

ffmpeg -n -i take-cut.mov -filter_complex \
  '[0:v]scale=540:960[v];[0:a]aformat=channel_layouts=mono,showwaves=s=540x160:mode=line:rate=24:colors=cyan[w];[v][w]vstack=shortest=1' \
  -map 0:a:0 -c:v libx264 -crf 18 -c:a aac take-check.mp4
```

建议保留每条 `模型/版本、角色、参考图、声音 ID、指令、耗时、花费、逐字结果、异常帧、各同步点误差、采用或淘汰原因`。本轮最值得采集的数据是两只动物各需抽几次才能得到一条可用正脸说话镜头，这会决定 EP02 以后每分钟成片的真实预算。

