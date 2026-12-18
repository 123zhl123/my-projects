# 《707 动物合租屋》专项技术实证调研：AI 漫剧 & AI 萌宠「视频 / 口型 / 配音」工业管线顺序、原生声纹锁定与「直出 + 等时换声」深度评估

> **调研日期**：2026-12-18  
> **调研角色**：技术实证、官方能力核验与连续剧架构选型（Antigravity · Gemini 4 Neon）  
> **前置基线**：[FINAL-SYNTHESIS-RECOMMENDATION.md](FINAL-SYNTHESIS-RECOMMENDATION.md)、[codex-tech-feasibility.md](codex-tech-feasibility.md) 及 Pilot A 实拍产物（`pilot-A/raw/dog_speak.mp4`、`cat_speak.mp4`，均为 `720×1280` H.264 / `24 fps` / `48 kHz` AAC / `10.03s`）  
> **事实分级说明**：本文严格区分 **`[官方证实]`**（直接核验官网 API 文档、模型卡或 GitHub 源码）、**`[行业实证]`**（2025–2026 创作者与评测基准普遍反馈）与 **`[待实测]`**（针对本项目写实中华狸花猫与浅金毛犬需在本机/账号实跑验收的指标）。

---

## 核心结论速览（Executive Summary）

1. **用户的直觉 100% 切中底层架构真相——配音音色必须独立锁定**：经直接核验 Google 官方 API 文档，无论是 **`Veo 3.1 GA`**（`Audio: Not supported`）还是当前 Gemini 客户端底层对应的 **`Gemini Omni 1.2 Flash`**（明确声明不支持上传音频参考、不支持语音编辑、且**参考视频中的音轨会被直接忽略**），均**不存在跨镜头/跨集的声纹锁定（Voice ID）机制**。仅靠文本提示词描述音色，在 50 集连续情景剧中必然出现跨镜飘音、性别/年龄感游移与偶发抢加底乐。
2. **AI 漫剧与 AI 萌宠在「管线顺序」上存在根本赛道分化**：
   - **AI 漫剧（人脸/二次元）**：工业界主流采用 **顺序 ①（先配音定总时长 → 生画面/对口型）** 或 **顺序 ②（先出无声视频抽卡 → 事后可灵/即梦/LatentSync 对口型）**，其底层前提是人脸关键点（68/106 点）与嘴唇遮罩高度成熟。
   - **AI 萌宠（写实裸毛四足猫狗）**：**顺序 ②（已有无声动物视频 → 事后原像素改口型）在 2026 年底依然没有工业级高稳态可靠工具**。传统开源与商业 V2V 对口型模型因强依赖人脸检测与人类口腔先验，对写实动物极易漏检、长出整齐人类白牙或嘴周毛发沸腾。写实萌宠的唯二可行高质路线，只有 **顺序 ①（先独立配音 → 音频驱动单图/全模态重生成）** 与 **顺序 ④（原生音画直出拿顶级表演口型 → 人声分离 + 等时换声 Post-VC 锁音色）**。
3. **「音画同步直出 + 等时换声（顺序 ④）」技术上高度可行，但存在 3 个源码级/参数级生死雷区**：
   - 若用开源 **`Seed-VC`**，源码核验表明：**v1 (`--length-adjust 1.0`) 与 v2（必须关闭 `convert_style=False` 走 CFM-only 分支）数学上严格锁定输出梅尔帧数等于源音频帧数（11.6 ms/帧），可实现零结构性口型漂移**；一旦误开 v2 的 `convert_style=True`，其内置 AR 模型会先做 token 去重再重新预测时长，**必然毁掉口型同步**。
   - 若用商业 **`ElevenLabs Voice Changer v2`**（2026 年已升级至 48 kHz 原生输出），官方 API 文档明确要求 **`cadence_strength = 0`**（0% 才严格锁死源语速与停顿；>0% 会改变音频时长），且非 Pro 档导出 MP3 存在约 25–50 ms 编码器首部延迟，回贴前须做首音对齐。
   - 面对 Gemini 偶发偷加的轻钢琴底乐，分离工具应首选 **`BS-RoFormer / Mel-Band RoFormer`**（via `python-audio-separator`，原生支持 Apple Silicon MPS/CoreML，人声 SDR 11–14+ dB），而非易残留相位伪影的 `Demucs v4`（8.9–10 dB）。
4. **给《707 动物合租屋》的架构拍板**：
   - **即刻落地（Top 1，榨干现有 Gemini 底座）**：采用 **顺序 ④（Gemini 原生短句直出 + BS-RoFormer 去底乐 + 等时 Post-VC 锁音色）+ 55%–65% 无对白动作/证物混剪**，单集对白换声边际成本仅 **¥0（本地 Seed-VC）至 ¥1.5（ElevenLabs Starter）**。
   - **中长期工业化（Top 2，接入国内全模态平台）**：采用 **顺序 ① 升级版（固定母带配音：豆包 3.0 / MiniMax 2.8 HD / 本机 MLX IndexTTS-2 → 特写对白走即梦 OmniHuman 1.5、大动态/双角戏探索火山方舟 Seedance 2.5 480p Draft 抽卡 + `@音频1`）**。
   - **最关键资产沉淀**：先为菲姐和贤哥各定死一条 **10 秒 48 kHz 无底噪标准声纹母带**——同一份母带在 Top 1 当换声目标、在 Top 2 当配音/克隆源，**两条路线资产 100% 互通、零沉没成本**。

---

## 模块一：「视频 · 口型 · 配音」四种生产顺序的技术实证与赛道分化

### 1.1 四大工业管线横向对比（AI 漫剧 vs AI 写实萌宠）

| 管线顺序 | 典型技术链路 | AI 漫剧（人脸 / 二次元）落地现状 | AI 萌宠（写实裸毛四足猫狗）落地现状 | 跨 50 集音色锁定 | 动作自然度（防站桩） |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **顺序 ①：Audio-First**<br>先配音 → 音频驱动视频/口型 | `剧本` → `TTS/真人定死音轨与秒数` → `单图+音频驱动（OmniHuman / MultiTalk / Seedance @音频）` | **主流主力线之一** `[行业实证]`。先定干音能精准锁死每镜秒数（避免 5s 视频塞 7s 台词），适合对白密集型动态漫与网文剧。 | **最稳的商业工业化线** `[官方证实]`。即梦 OmniHuman 1.5 明确支持写实宠物图 + 自定义音频驱动；缺点是单图驱动动作幅度受限、易有“大头播报感”，需用 55%–65% 动作反打镜头化解。 | **★★★★★（100% 绝对锁死）** | ★★★☆☆（特写稳，大动态较弱） |
| **顺序 ②：Video-First → Post-Lipsync**<br>先出无声视频 → 事后改口型 + 贴配音 | `抽卡挑无声动态视频` → `V2V 改嘴（可灵/即梦对口型 / LatentSync / MuseTalk）` → `贴干音` | **AI 漫剧重度采用** `[行业实证]`。先低成本把构图、运镜、打戏抽好，再只给露脸镜头批量跑对口型，改词不废画面。 | **写实猫狗基本不可用（高危雷区）** `[官方证实+源码核验]`。绝大多数 V2V 改嘴工具依赖人类面部关键点与唇部遮罩，对写实动物极易漏检报错、长出人类白牙或嘴周毛发闪烁。 | **★★★★★（音轨独立）** | ★★★★☆（仅限人脸成立；动物画面崩坏） |
| **顺序 ③：Joint Audio-Video**<br>视频 + 口型 + 配音同步直出 | `提示词 (+参考图/主体)` → `多模态大模型一次直出音画（Gemini Omni / Veo / Seedance / Kling 3.0 / Wan 2.6 / Vidu Q3）` | **2026 快速崛起** `[行业实证]`。单镜情绪、眼神、环境音与嘴型融合度最高，但在不支持 Voice ID 的模型上连载跨镜飘音严重。 | **单镜演技与防站桩天花板** `[Pilot A 实测+行业实证]`。下颌开合与耳朵、眼神、呼吸、身体动作一体建模，无“贴图感”；**致命短板是无外部音频约束时跨镜必然飘音，且偶发错字/偷加 BGM**。 | **★☆☆☆☆ ~ ★★★☆☆**（视平台是否支持官方声纹绑定而定，见 1.3 节） | **★★★★★（原生联合建模，零站桩）** |
| **顺序 ④：Joint + Post-VC / STS**<br>音画同步直出 → 人声分离 + 等时换声锁音色 | `原生音画直出拿表演与口型` → `BS-RoFormer 剥离干声` → `Seed-VC / ElevenLabs STS 等时换固定音色` → `回封原视频` | **海外 Veo/Kling 电影感创作者常用变体** `[行业实证]`。保留原视频顶级表演和原生同步嘴型，用 ElevenLabs STS 统一全片广播级角色音色。 | **极契合《707》当前 Gemini 底座的“破局解”** `[技术逻辑证实 / 待 30 分钟实测]`。把“顶级动物表演+精准口型”和“跨 50 集声纹一致”解耦，兼得顺序 ③ 的演技与顺序 ① 的声纹稳定性。 | **★★★★☆ ~ ★★★★★**（取决于源声纯净度与换声目标匹配度） | **★★★★★（无损保留原视频像素 `-c:v copy`）** |

---

### 1.2 核心深挖：为什么 AI 漫剧能大量用「顺序 ②（先出无声视频再对口型）」，而写实动物极易翻车？到底有没有可靠的动物 V2V 改嘴模型？

#### 1) AI 漫剧跑通顺序 ② 的底层前提
在 2025–2026 年的红果短剧与抖音 AI 漫剧工业流中，工作室普遍把“画面抽卡”和“嘴型对齐”拆开，原因是人类/二次元拟人脸拥有高度标准化的几何先验：
- 检测端：`InsightFace`（106 点）、`MediaPipe`、`DWPose/FaceAlignment`（68 点）、`YOLOFace` 能 99% 稳定框出人类下巴与唇缘；
- 重绘端：`LatentSync`、`MuseTalk 1.5`、`Sync Labs` 及可灵/即梦人物对口型本质是在**原视频下半脸打 Mask 做音频条件 Inpainting（局部重绘）**，因此原视频的头发、衣服、背景与运镜纹丝不动。

#### 2) 写实猫狗在顺序 ② 上翻车的三大物理死穴
结合前期 [codex-tech-feasibility.md](codex-tech-feasibility.md#L104-L116) 的源码逐行核查与本轮交叉核验：
1. **检测链路直接抛错**：`LatentSync`、`MuseTalk 1.5`、`Hallo2/3`、`Sonic`、`SadTalker`、`Wav2Lip` 均硬编码人类脸框或关键点提取，写实狸花猫/金毛犬大概率直接无框报错，即使手动指定 `--box` 也会因缺乏犬吻/猫颌坐标变换而错位；
2. **训练域先验污染（长人牙/人唇）**：人脸 Inpainting 权重会把“张嘴发元音/爆破音”映射到人类唇形与整齐白色门牙，导致猫狗嘴部瞬间长出诡异人牙或双下巴；
3. **动态吻部透视遮挡**：犬科吻部长、猫科胡须密，转头时唇缘 3D 透视剧烈变化，2D 下半脸局部重绘必然引发毛发高频闪烁（boiling）与鼻头融化。

#### 3) 2026 年底核查结论：**是否存在“已有无声写实动物视频 → 事后原像素改口型”的可靠模型？**

| 候选模型 / 平台 | 路线属性 | 对写实猫狗 V2V 改嘴的核验结果 | 结论 |
| :--- | :--- | :--- | :--- |
| **LatentSync / MuseTalk 1.5 / Wav2Lip / SadTalker / Hallo2-3** | 开源 V2V / I2V | `[源码证实]` 硬依赖人脸检测与人类 3DMM/下半脸先验，写实猫狗全线不适用。 | **淘汰** |
| **Sync Labs (`lipsync-2`)** | 商业 V2V API | `[官方证实]` [Sync Labs 官方文档](https://sync.so/docs/models/lipsync) 明确声明不支持动物与非类人脸。 | **淘汰** |
| **可灵传统对口型（独立 Lip-Sync）** | 商业 V2V | `[二手+社区实证]` 规则明确面向真实/2D/3D 人物角色，写实猫狗高频反馈漏检、胡须糊化或像嚼空气。 | **不推荐** |
| **即梦 OmniHuman 1.5** | 商业 **I2V（顺序 ①）** | `[官方证实]` [火山引擎文档](https://docs.volcengine.com/docs/jimeng-ai/product-introduction?lang=zh)与[研究主页](https://omnihuman-lab.github.io/v1_5/)明确支持**写实宠物 + 自定义音频**，但输入为**单张参考图重生成全画面**，并非保留已有无声视频像素的 V2V 局部改嘴。 | **极佳，但属顺序 ①** |
| **MeiGen-AI InfiniteTalk**（2025.08 开源） | 开源稀疏帧 V2V / I2V | `[源码证实]` [InfiniteTalk GitHub](https://github.com/MeiGen-AI/InfiniteTalk) 支持输入已有视频 + 音频做稀疏帧重绘（联动头/身/嘴），突破了传统仅改嘴框限制；但训练域以人类配音为主、非动物专用，且重绘全帧（非原像素不动）、依赖 NVIDIA CUDA + xformers，Mac 24GB 无法直跑。 | **非动物稳态解** |
| **美团 LongCat-Video-Avatar 1.5 / 1.6**（2026.05 / 2026.11 开源） | 开源 **I2V / T2V（顺序 ①）** | `[官方证实]` [LongCat-Video GitHub](https://github.com/meituan-longcat/LongCat-Video) 1.5 版将编码器换为 Whisper-Large，明确声明**泛化至 anime 与 animals**，支持单/多路音频驱动；但它是 Audio-Text-Image-to-Video 生成而非已有无声视频局部改嘴，且依赖 CUDA + FlashAttention-2。 | **潜力开源顺序 ①，需云 GPU** |
| **PixVerse Video Lip-Sync** | 商业 V2V / I2V | `[官网宣称 / 待实测]` [PixVerse 官网](https://pixverse.ai) 宣传支持宠物视频/图片对口型，但公开资料多为英文短句或拟人卡通展示，缺乏写实四足猫狗说中文且不露人牙的可靠实证。 | **低优先级备选** |
| **Seedance 2.0 / 2.5 视频编辑（`@视频1` + `@音频1`）** | 商业全模态编辑 | `[官方证实]` [火山方舟 Seedance 2.5 教程](https://docs.volcengine.com/docs/ark/seedance-2-5?lang=zh)支持同时传入视频与音频参考，但底层是全模态扩散重生成（会微调光照与背景帧），更接近“以视频作运镜/动作参考 + 音频驱动重绘”，而非传统无损局部改嘴。 | **可作高阶顺序 ①/③ 混合探索** |

> **本节铁律结论**：截至 2026 年 12 月，**“先出无声写实猫狗视频 → 事后不动原画面仅改嘴型”尚无可靠工业级方案**。在《707》项目中，应彻底放弃顺序 ②，绝不要先生成无声张嘴/闭嘴猫狗视频再指望后期工具贴嘴型。

---

### 1.3 2025–2026 主流音画同出视频模型「官方声纹一致性机制」一手核查矩阵

为彻底厘清“哪些模型能靠原生机制跨镜锁音色、哪些必然飘音”，本轮逐一核验了 6 大阵营的官方 API 文档与模型发布页：

| 模型阵营 | 代表版本（截至 2026.12） | 官方是否支持「音频参考 / 声纹锁定」？ | 官方具体机制与 API 参数核验 `[官方证实]` | 对《707》写实猫狗连续剧的现实判断 |
| :--- | :--- | :--- | :--- | :--- |
| **Google Gemini Omni / Veo** | **`gemini-omni-1.2-flash`**<br>`veo-3.1-generate-001` (GA) | **❌ 明确不支持** | 1. [Veo 3.1 GA 官方文档](https://docs.cloud.google.com/gemini/platform/models/veo/3-1-generate) 模态表白纸黑字标注：**`Audio: Not supported`**（仅 Text/Image 输入，Video 输出）。注：Gemini API 中的 Veo 3.1 Preview 已于 2026-10-22 下线。<br>2. [Gemini Omni Flash 官方文档](https://aistudio.google.com/docs/omni#limitations) Limitations 条款明确列出：<br>   - *"Uploading audio inputs or audio references is unsupported in the current version of the API."*<br>   - *"Voice editing is not supported."*<br>   - *"Reference videos work best for visual likenesses (any audio in a reference video is ignored)."*<br>   - 仅支持通过 `previous_interaction_id` 对**同一段视频**顺延续写（最长至 30s），**不支持跨场/跨集复用声纹**。 | **跨镜飘音是 100% 确定的官方限制**。用 Gemini 直出单镜演技极佳，但**绝不能指望靠提示词锁住 50 集菲姐/贤哥的音色**，必须搭配独立换声（Post-VC）。 |
| **字节跳动 Seedance** | **`Doubao-Seedance-2.5`** (`260628`) / `2.5-flash` (`261115`)<br>`Doubao-Seedance-2.0` (`260128`) | **✅ 支持（2.5 完整支持，2.0 部分支持）** | 1. [火山方舟 Seedance 2.5 官方教程](https://docs.volcengine.com/docs/ark/seedance-2-5?lang=zh)能力矩阵标明：全模态参考中的**音频参考**在 `2.0` 为 `◐`（部分支持，最多 3 段音频/总长 ≤15s，须配图/视频），在 **`2.5` 升级为 `◉`（完整支持，最多 10 段音频，flash 5 段，最长直出 30s）**。<br>2. 官方提示词规则明确支持用 **`@音频1` 指定角色音色/情绪**，台词用 `{台词}` 标记，且 2.5 新增 **480p Draft 样片抽卡模式**与 **MOV（H.264 + 无损 PCM 音频）**输出。<br>3. `[官方价格]` 2.5 无视频输入 720p 折合约 **1.51 元/秒**（480p Draft 仅 **0.67 元/秒**），2.0/2.5-flash 约低 34%。 | **国内全模态音画同出最强潜力股**。可用固定 `@音频1`（菲姐/贤哥母带）在生成时同时锁定外貌与音色；**`[待实测]`**：写实四足猫狗在 Seedance 2.5 下中文口型准确率、不露人牙率与跨镜音色还原度（是否会受画面动物形态影响而轻度飘移）。 |
| **快手可灵 Kling** | **Kling 2.6 / 3.0 / Omni (O3)** | **✅ 官方支持自定义 `voice_id` 与主体绑定** | 1. [可灵开发者文档](https://app.klingai.com/global/dev)及 API 规范提供 **`/v1/general/custom-voices`** 接口，可上传 5–30 秒干净单人声创建专属 `voice_id`。<br>2. 视频生成接口支持 **`voice_list`**（在提示词中用 `<<<voice_1>>>` / `<<<voice_2>>>` 分配角色说话）或通过 **`element_list`（全能主体 3.0）将主体外观与专属音色绑定**（注：部分接口下 `voice_list` 与 `element_list` 存在互斥规则，且须开启 `sound=on`）。 | **原生角色声纹体系最像工业化“演员库”**。但 `[行业实证]` 表明可灵对写实动物嘴型的专向稳定性历来弱于即梦 OmniHuman 1.5，`[待实测]` 动物主体绑定自定义人声 `voice_id` 是否容易触发拟人嘴/人牙。 |
| **阿里通义万相 Wan** | **`wan2.5-i2v`** / **`wan2.6-i2v`** / **`wan2.6-r2v`** | **✅ 支持音频输入与参考视频携声** | 1. [阿里云百炼 Wan API 文档](https://help.aliyun.com/zh/model-studio/)证实：`wan2.5/2.6` 视频合成接口原生支持 **`input.audio_url`**（3–30 秒 WAV/MP3，≤15MB），可直接拿外部配音驱动视频口型与动作。<br>2. **`wan2.6-r2v`（Reference-to-Video）** 支持传入 2–30 秒参考视频，同时提取主体外观与**音色特征**用于多镜头续拍。 | 架构上极适合“先配音 → `audio_url` 驱动（顺序 ①）”或“参考视频携声（顺序 ③）”。`[待实测]` 写实猫狗中文对口型自然度与防人牙表现。 |
| **生数 Vidu** | **Vidu Q2 Pro / Vidu Q3** | **✅ 支持音频参考（平台级）** | 1. [Vidu 官网](https://www.vidu.com)证实 Vidu Q3 支持最长 16 秒音画同出（对白/旁白/音效/BGM 一体化）。<br>2. 平台提示词支持参考音频上传与 `@主体 参考 @音频 说：xxx` 音色控制语法。 | 动漫/二次元漫剧口碑极强；写实四足动物口型与防人牙缺乏一手实证，`[待实测]`。 |
| **OpenAI Sora 2** | `sora-2` / `sora-2-pro` | **⛔ 已全面关停（淘汰）** | `[官方证实]` Sora 2 曾主打许可制 Cameo（录真人点头报数锁定外貌+声音），但 OpenAI 已于 **2026-04-26 关闭 Sora 消费端 App/Web**，并于 **2026-09-24 正式下线 `sora-2` Videos API**。 | **直接移出选型池**。 |

---

## 模块二：硬核深挖——「音画同步直出 + 等时换声（Post-VC / STS）」到底靠不靠谱？

这是当前最贴合《707》已跑通的 **Gemini Mac 客户端 Pilot A 底座** 的“零切换成本杀手级方案”。下面从完整工程链路与 4 个核心硬问题逐一拆解实证。

### 2.1 完整端到端工业链路拆解

```text
[1] Gemini 客户端原生音画直出 (720×1280, 24fps, 48kHz AAC, 4–6s 单角短句)
        │  （提示词仍强约束：no background music, close-mic dry vocal，先从源头压低底乐概率）
        ▼
[2] FFmpeg 无损拆流
        ├── 视频轨：保留原始 H.264 视频流（全程 -c:v copy，零重编码画质损失）
        └── 音频轨：导出 48kHz 16-bit PCM WAV（避免 AAC 二次压缩损齿音）
        ▼
[3] 人声 / 背景声分离（按需触发：仅当原声混入钢琴底乐或明显房间轰鸣时执行）
        ├── 首选：python-audio-separator + BS-RoFormer / Mel-Band RoFormer（MPS/CoreML 加速）
        ├── 或商业一体：ElevenLabs Voice Changer 开启 remove_background_noise=true
        └── 质检门禁：复听分离后干声的清擦音（s/sh/x）与吸气气口，若被切碎直接重抽该镜
        ▼
[4] 等时语音转换（Isochronous Post-VC / STS）—— 1:1 映射为菲姐/贤哥固定 10s 标准母带音色
        ├── 商业极速/高保真线：ElevenLabs Voice Changer v2 (48kHz, cadence_strength=0)
        └── 开源零月费本地线：Seed-VC v2 (convert_style=False, CFM-only) 或 v1 (length_adjust=1.0)
        ▼
[5] 时序校准与母带混音
        ├── 首音/重音/尾音波形对齐（消除 MP3 priming delay 或编码器首尾静音偏移）
        ├── 统一响度至 -16 LUFS，高通滤除 <80Hz 隆隆声
        └── 铺回全剧统一的“707 客厅极轻环境底噪（-42 dBFS）”+ 喜剧音效（叮/噔）
        ▼
[6] FFmpeg 无损回封：-map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -b:a 192k -ar 48000
```

---

### 2.2 必须查清的 4 个硬问题（源码与官方文档逐项核验）

#### 硬问题 1：Post-VC / STS 转换后，嘴型同步会不会漂移？辅音咬字对齐吗？

**核心结论**：**选对架构与参数就不会产生结构性漂移（误差可控制在 ≤ 0.5–1 帧，即 ≤ 20–42 ms，远低于人眼对 24 fps 视频 2 帧 / 83 ms 的可感知阈值）；但有 3 个极易踩中的致命陷阱会直接毁掉同步！**

1. **陷阱一（Seed-VC v2 源码级核验）—— 严禁开启 `convert_style=True`**：
   - 直接核查 [Seed-VC `inference.py`](https://github.com/Plachtaa/seed-vc/blob/main/inference.py)（v1）与 [`modules/v2/vc_wrapper.py`](https://github.com/Plachtaa/seed-vc/blob/main/modules/v2/vc_wrapper.py)（v2）源码：
     - **Seed-VC v1（安全）**：`target_lengths = int(mel.size(2) * length_adjust)`，当 `--length-adjust 1.0` 时，Length Regulator 强制将 Whisper 语义特征插值对齐到**与源音频完全一致的梅尔帧数**（`22050 Hz / hop 256` 或 `44100 Hz / hop 512`，单帧均为 `11.6 ms`），输出时长与每个音节起止时间戳严格 1:1 锁定。
     - **Seed-VC v2 `convert_style=False`（安全，默认）**：源码第 632 行走 `else:` 分支，**完全跳过 AR 自回归模块**，直接执行 `self.cfm_length_regulator(source_content_indices, ylens=source_mel_len)`，同样 100% 帧级锁定源音频时长与节拍。
     - **Seed-VC v2 `convert_style=True`（高危！必漂移）**：源码第 576–600 行会先执行 `duration_reduction_func`（合并连续重复的窄语义 token，抹掉原始帧时长！），再由 90M AR 模型重新自回归生成时长 `chunk_ar_out`，导致句中停顿与字长重新分配——**绝对不可用于对口型视频的 Post-VC**。
2. **陷阱二（ElevenLabs Voice Changer v2 官方文档核验）—— 必须锁定 `cadence_strength = 0` 且防范 MP3 延迟**：
   - 核查 [ElevenLabs Voice Changer API 文档](https://elevenlabs.io/docs/api-reference/speech-to-speech/convert)与[产品指南](https://elevenlabs.io/docs/eleven-creative/playground/voice-changer)：
     - **`cadence_strength`（0–1，默认 0）**：官方明文警告——设为 `0` 时严格沿用源音频的语速与停顿；设为 `>0` 会向目标音色的语速习惯靠拢，**直接改变输出时长（"Changes the output's duration"）**！做对口型换声必须锁死 `0`。
     - **MP3 编码器 Priming Delay**：ElevenLabs Starter/Creator 档 API 默认输出 `mp3_44100_128`（44.1 kHz PCM/WAV 需 Pro 档）。MP3 编码规范天然会在片头插入约 576–1152 samples（13–26 ms，部分解码链可达 40–50 ms，约 1 帧）的静音填充。回贴前只需用 FFmpeg/波形图比对源、目标首音节起音点，平移一次固定偏移即可归零。
3. **陷阱三（跨性别/跨音域硬转导致的辅音软化）**：
   - 在等时 VC 中，元音包络与双唇爆破音（`b / p / m`，如“**不**是我、**破**窗、野**猫**”）的能量突变点由源音频声学特征锚定，对齐精度极高；
   - 但如果 Gemini 某次抽卡把贤哥（目标年轻男声）误配成极细童声，或把菲姐（目标成熟女中音）配成浑厚男低音，强行跨 12 个半音换声会导致清擦音/气口轻度滞后或发音含糊。**规避铁律**：在 Gemini 提示词里仍需锁死大性别与大致音域（`young adult male` / `mature contralto female`），让 Post-VC 只负责“同音域内精锁唯一声纹”，而非“男转女魔改”。

---

#### 硬问题 2：原声带轻微底噪或 Gemini 偷加钢琴底乐时，人声分离 + STS 会不会产生电音/金属伪影或损失喜剧气口？

**核心结论**：**会有一定风险，且风险高度取决于分离模型选型与底乐响度；但通过“提示词源头抑制 + BS-RoFormer 高精度分离 + 门禁止损”可将损耗控制在短视频完全不可察的水平。**

1. **声学翻车机理**：
   - Gemini 原生视频偶发偷加的“温馨/悬疑轻钢琴”主能量集中在 **250 Hz – 3.5 kHz**，与中文普通话的基频（F0）及第一、二共振峰（F1/F2）严重重叠。
   - 如果分离不干净，残留的钢琴泛音进入 VC 模型后，会被 RMVPE（基频提取器）误判为说话人的超高音抖动，或被语义编码器误读为摩擦音，输出端就会立刻出现**金属电音（metallic ringing）、颤音怪腔或句尾拖泥带水**。
   - 反过来，如果降噪/分离过狠（如强力语音增强门限），会把《707》喜剧表演最值钱的 **0.15 s 心虚短促吸气、菲姐的鼻腔轻哼“哼/哦？”** 误当噪声一刀切掉，瞬间丧失“人味”。
2. **分离模型实证对比（Apple Silicon 实操向）**：

| 工具 / 模型 | 公开人声分离 SDR 水平 | 钢琴底乐剥离 & 中文气口保留表现 | 本机 Apple M6 (24GB) 适配 |
| :--- | :--- | :--- | :--- |
| **`BS-RoFormer` / `Mel-Band RoFormer`**（通过 [`python-audio-separator`](https://github.com/nomadkaraoke/python-audio-separator) CLI 调用） | **`11 – 14+ dB`** `[行业实证: MVSEP 榜单]` | **当前开源天花板**。频带细分 + RoPE 注意力机制对中频钢琴剥离最干净，立体声相位涡旋（underwater）伪影远低于旧模型，对轻哼与齿音保留最佳。 | `[官方证实]` README 明确支持 macOS Sonoma+ Apple Silicon，**PyTorch 走 MPS、ONNX 走 CoreML 加速**，单条 5s 音频数秒完成。 |
| **`Demucs v4` (`htdemucs_ft`)** | **`8.9 – 10.0 dB`** `[行业实证: MUSDB18-HQ]` | 速度快、多轨均衡，但在轻人声+轻钢琴场景下高频易残留微弱琴声渗漏（bleed）与轻微相位发虚，送进 RVC/Seed-VC 后更容易诱发颗粒感。 | 支持 MPS/CPU，适合作为兜底对照。 |
| **ElevenLabs 内置 `remove_background_noise`**（Audio Isolation） | 商业闭源（未公开 SDR） | `[官方文档证实]` 针对对话底噪与轻度环境声优化，勾选即可一键生效；但对**高响度配乐/清晰钢琴旋律**的彻底剥离能力通常不如专用音乐源分离模型 `BS-RoFormer` `[行业经验]`。 | 零本地配置，API/Web 一键开启。 |

3. **工程止损红线**：
   - 正常轻底噪/极轻钢琴 → 走 `BS-RoFormer` 剥离后，**必须人耳盲听分离后的干声**；只要“不是/破/猫”清晰、吸气和冷笑气口完整，再进 VC 几乎无电音。
   - 若某条 Gemini 镜头偷加了高响度交响/钢琴彻底盖住轻哼 → **不要死磕多级降噪**，直接重抽该镜（单镜 Gemini 生成仅几分钟，强行修音必损表演质感）。

---

#### 硬问题 3：开源方案（Seed-VC / RVC 在本机 Apple M6 24GB）vs 商业方案（ElevenLabs Voice Changer v2 / 国内换声工具）实证对比

| 维度 | **Seed-VC（v1 / v2，开源本地）** | **RVC v2 / Applio（开源本地）** | **ElevenLabs Voice Changer v2（商业首选）** | **火山引擎·豆包流式音色转换 / MiniMax（国内商业）** |
| :--- | :--- | :--- | :--- | :--- |
| **声纹输入门槛** | `[官方证实]` **零样本 1–30 秒**干净参考音即刻克隆（推荐 6–10 秒）；也可仅用 1 条音频微调 100 步提升相似度。 | `[官方证实]` 需为每个角色准备 **10 分钟以上**干净授权干声训练专属权重 + FAISS 索引。 | `[官方证实]` 支持 17,000+ 语音库、**Voice Design 纯文字捏声**或即时/专业声音克隆（`voice_id` 全局锁定）。 | 火山引擎[流式音色转换 API](https://www.volcengine.com/docs/6561)支持预设与定制音色（输入限 16kHz 16-bit PCM）；MiniMax 主打 TTS/克隆/人声隔离，公开 API 非离线等时 STS 主力。 |
| **输出采样率与听感** | `[源码证实]` v1 语音版 & **v2 均为 `22.05 kHz`**（仅 v1 歌唱 F0 版为 `44.1 kHz`）。官方 [`EVAL.md`](https://github.com/Plachtaa/seed-vc/blob/main/EVAL.md) 在中文 M4Singer 评测中**相似度（SECS）与清晰度（CER）胜过单人训练的 RVCv2**，但作者坦承 **DNSMOS 综合音质略低于 RVCv2**（偏闷/高频空气感略逊）。 | `40 kHz / 48 kHz`。同音域训练充分时音质饱满、DNSMOS 高，但跨音域或底噪输入时电音/机械感明显高于扩散类模型。 | `[官方证实]` **Voice Changer v2 默认输出 `48 kHz`** 广播级音质，官方重点强化了**低语、叹气、冷笑、气口与动态角色表演（`Expressive` 模式）**；中文支持需针对儿化音/轻声盲听验收 `[待实测]`。 | 火山流式 VC 以 **16 kHz** 实时互动/直播变声为设计目标，高频带宽明显窄于 48 kHz 影视级制作需求。 |
| **严格等时保口型** | `[源码证实]` **极稳**：v1 设 `--length-adjust 1.0`；v2 **必须设 `convert_style=False`**。 | `[源码证实]` **极稳**：固定帧移提取特征，严格等长。 | `[官方证实]` **极稳**：v2 **必须设 `cadence_strength=0`**；非 Pro 档导出 MP3 需对齐 ~25ms 编码延迟。 | 流式帧同步，但更偏向实时流而非离线帧级精细回贴。 |
| **Apple M6 24GB 实操门槛** | `[源码证实]` 提供 `requirements-mac.txt`，原生支持 `mps`，且 v2 CFM 推理块显式 `dtype=torch.float32` 防 MPS 精度异常；参数量仅 67M–200M，24GB 内存极充裕。**唯一前置门槛**：需装独立 Python 3.10 虚拟环境（本机目前仅系统 Python 3.9.6）。 | macOS MPS 历史上常踩 `rmvpe`/faiss/依赖版本坑，配置与训练时间成本远高于 Seed-VC。 | **零本地配置**（Web Playground 直接拖入音频/视频即可试跑，API 一个 `curl` 调用）。 | 需企业/个人实名 +86 账号接入 WebSocket/SDK，离线剪辑流适配度不如 ElevenLabs。 |
| **成本账（按单集 1 分钟纯对白算）** | **¥0 / 集**（纯电费） | **¥0 / 集**（但前期需录/训角色库） | `[官方证实]` **1,000 credits / 分钟**：<br>- **Free 档**：10,000 credits = **10 分钟免费实测**（不可商用）；<br>- **Starter ($6/月)**：30,000 credits = 30 分钟商用 → **约 $0.20（¥1.45）/ 集**；<br>- **Creator ($22/月)**：121 分钟 → **约 $0.18（¥1.30）/ 集**。 | 按量/并发包计费，单价低但音质与离线工作流非影视最优。 |

> **小结**：**验证期（本周）用 ElevenLabs Free 档（0 装包、10 分钟免费额度、48 kHz 顶配）直接验证“Post-VC 到底保不保得住口型与喜剧人味”；一旦验证通过，商用初期买 $6/月 Starter（每集不到 ¥1.5），或花 30 分钟配好本机 Python 3.10 + `Seed-VC` 实现零月费完全离线闭环！**

---

#### 硬问题 4：终极对比——「Post-VC（顺序 ④：Gemini 直出 + 等时换声）」vs「Audio-First（顺序 ①：独立配音 → 即梦 OmniHuman 1.5 / Seedance 2.5）」谁综合胜出？

按《707 动物合租屋》**连续制作 50 集、每集 60 秒（含约 25–30 秒正面/微侧张嘴镜头 + 30–35 秒无对白动作/证物反打镜头）** 的真实商业账本对比：

| 核心评估维度 | **方案 A：顺序 ④（Gemini 直出 + BS-RoFormer + Post-VC 换声）** | **方案 B1：顺序 ①（豆包 3.0/MiniMax/IndexTTS-2 + 即梦 OmniHuman 1.5）** | **方案 B2：顺序 ①/③ 融合（独立配音母带 + 火山方舟 Seedance 2.5 `@音频1`）** |
| :--- | :--- | :--- | :--- |
| **跨 50 集音色 100% 一致** | **★★★★☆（90–95%）**：同一目标母带锁死音色，但极端原声情绪/音域飘移时，换声后质感会有 ±5% 轻微起伏。 | **★★★★★（100% 绝对一致）**：全剧每句台词直接来自同一套锁定 TTS/演员母带，音质纯净零损耗。 | **★★★★☆ `[待实测]`**：官方支持 `@音频1` 控音色，但扩散重生成的音频仍可能带轻微环境融合波动，纯度略逊直接回贴干声母带。 |
| **动作流畅度（防站桩）** | **★★★★★（断层领先）**：Pilot A 已实测验证，猫狗转头、缩耳、眼神闪躲、呼吸与下颌开合浑然一体，完全没有数字人站桩感。 | **★★★☆☆（需靠剪辑补救）**：单张参考图重生成，头肩微动自然，但大幅度跑跳/转身/双角交互易畸变，必须把张嘴镜切碎到 3–5 秒并配大量反打镜。 | **★★★★★ `[待实测]`**：原生多镜头与大动态物理建模最强，且支持双角同框与最长 30s 连续演绎；但猫狗口型防人牙率尚未经本案实拍验证。 |
| **中文台词准确率 & 喜剧导演微调** | **★★★☆☆（短板所在）**：依赖 Gemini 原生中文吐字，偶尔出现吞字、多字、轻重音没踩在笑点上，**改一个字就得重抽整条视频**（Post-VC 只能换音色，改不了错字！）。 | **★★★★★（绝对掌控）**：台词零错字，可反复抽 10 条配音直到冷笑、结巴、停顿 100% 戳中笑点，再一次性送去驱动画面，零废片。 | **★★★★☆**：传完定稿台词音频或 `{台词}` 引导，但扩散生成仍有一定抽卡率（可用 480p Draft 降低试错成本）。 |
| **单集 60s 边际视频+配音成本（含约 2× 抽卡冗余）** | **极低**：依托已有 Gemini 订阅额度（额外 API 成本 ¥0）；换声 **¥0（本地 Seed-VC）~ ¥1.5（ElevenLabs）**。 | **中等可控**：30s 张嘴镜 × 2 轮抽卡 × ~1 元/秒 ≈ **¥60 / 集**（若利用即梦网页端每日免费登录积分可压至 ¥10–¥30）；配音 ¥0–¥2。 | **中高**：30s 720p × 2 轮抽卡 × 1.51 元/秒 ≈ **¥90 / 集**（用 480p Draft 0.67 元/秒先筛动作口型，过关再升 720p 可压至 **¥65 / 集**）。 |
| **50 集总直接生成成本估算** | **≈ ¥0 – ¥75**（前提：Gemini 客户端配额持续稳定） | **≈ ¥1,500 – ¥3,000**（视免费积分利用率） | **≈ ¥3,250 – ¥4,500**（Seedance 2.5-flash 可再降约 34%） |
| **综合胜负判决** | **【当下性价比 & 敏捷度总冠军】**：最适合 **EP01–EP10 起号验证阶段**，零新账号门槛、演技不站桩、成本趋近于零。 | **【50 集规模化稳态冠军】**：一旦起号跑出流量进入日更/周更工业化、需要“台词 0 错字 + 声线 100% 统一 + 随时改词”，顺序 ① 综合稳定性胜出。 | **【高光大片/双角对骂升级武器】**：适合爆款集的高难双宠同框对手戏，不建议作为前期日常全片主力。 |

---

## 模块三：给《707 动物合租屋》的架构拍板建议与 30 分钟最小验证实验

### 3.1 架构拍板结论

1. **第一铁律：配音（角色声纹）必须独立于视频大模型之外受控**。  
   无论选哪条视频管线，都**绝对不能把菲姐、贤哥的长期 IP 声纹交给视频模型的文本提示词自由发挥**。Google 官方文档已明确 Gemini Omni / Veo 不支持音频参考或 Voice ID，单镜惊艳不代表连续剧可用。
2. **先立“707 声纹母带宪章”（零浪费双兼容资产）**：  
   立即为 **菲姐（高冷毒舌御姐狸花猫）** 与 **贤哥（憨厚嘴硬怂金毛）** 各锁定一段 **8–10 秒、48 kHz、无混响无底噪的标准干声母带**（来源三选一：ElevenLabs Voice Design / 豆包语音系统音色 / 本人或授权演员录演）。这份母带资产将在两条管线间 100% 通用：
   - 走 **Top 1（Post-VC）** 时，它就是 `Seed-VC` / `ElevenLabs Voice Changer` 的固定 `target voice_id`；
   - 切 **Top 2（Audio-First）** 时，它就是 `IndexTTS-2` / `豆包` / `Seedance 2.5 @音频1` 的固定角色声纹源。

---

### 3.2 Top 1 / Top 2 落地管线推荐

#### 🥇 Top 1（即刻起号主力线 · 榨干本机已有 Gemini 底座）：「Gemini 短句原生直出 + Post-VC 等时锁音色 + 混合精剪」
- **适用阶段**：当前 Pilot → EP01 完整重制 → EP02–EP10 账号冷启动验证期。
- **标准操作流**：
  1. **张嘴镜头（35%–45% 画面时长）**：Gemini Mac 客户端单角 4–6 秒短句直出（提示词强锁定 `dry close-mic voice, no background music, subtle jaw movement, dark mouth cavity, no human teeth`），优先保证**吐字正确 + 表情神态自然 + 口型贴合**（不再苛求每次音色完全一致）。
  2. **去底乐 + 等时锁音色**：若镜头混入钢琴声，先经 `BS-RoFormer`（`audio-separator`）剥离人声；随后全剧菲姐镜头统一过 **`菲姐固定 voice_id`**，贤哥镜头统一过 **`贤哥固定 voice_id`**（验证期用 ElevenLabs Voice Changer v2 `cadence=0`；批量期可切本机 Python 3.10 + `Seed-VC v2` `convert_style=False` 降到零月费）。
  3. **动作/证物/反应反打镜（55%–65% 画面时长）**：沿用已有 Gemini 10s 动作素材与物证特写，配合 J-cut / L-cut 声画交错，并全片铺设一条统一的 707 客厅微弱空气底噪（`-42 dBFS`），彻底抹平跨镜听觉割裂感。

#### 🥈 Top 2（长期 50 集工业化/高密嘴炮线 · 接入国内多模态平台）：「独立母带配音（Audio-First）+ 分场景双引擎路由」
- **适用阶段**：当出现以下任一信号时切换——① 单集对白极密、Gemini 中文错字重抽耗时过高；② 账号跑出稳定流量，需要“改台词不废表演、声线 100% 广播级一致”。
- **标准操作流**：
  1. **独立配音定总时长**：用 **豆包语音 3.0**（原生 `[sarcastic]` / `[nervous]` / `[sighs]` 标签）或 **MiniMax 2.8 HD**（或本机 MLX `IndexTTS-2` 零月费）先把整集 60s 对白干音与喜剧气口完全演定、锁死每句精确秒数。
  2. **按镜头难度路由生成**：
     - **正面/微侧单角张嘴镜（3–5s）** → **即梦 OmniHuman 1.5**（写实宠物自定义音频驱动证据最硬、支持消费端每日免费积分与 API ~1 元/秒）；
     - **双角同框对骂 / 大动态转头张嘴镜** → **火山方舟 Doubao-Seedance-2.5**（先 480p Draft 抽卡 0.67 元/秒验口型防人牙，通过后升 720p + 传 `@音频1`）；
     - **无对白动作/反应/证物镜** → 继续用 **Gemini 10s** 零成本生成。

---

### 3.3 30 分钟最小实证测试方案（不碰 `ep01-canned-fish/` 与 `pilot-A/` 原文件）

本实验直接复用 `pilot-A/raw/dog_speak.mp4`（已核实为 `720×1280`、`24 fps`、`48 kHz AAC`、`10.03s`），所有新产出写入独立目录 `/Users/zhouhongli/my-projects/707-animal-apartment/research-lipsync-voice/pilot-B-vc-test/`。

#### Step 1（10 分钟）：硬测 Gemini 跨 3 镜到底飘不飘音
1. 打开 Gemini Mac 客户端，使用与 Pilot A **完全相同**的贤哥参考图与音色提示词（`年轻成年男声、清晰普通话、无配乐`），仅更换台词与景别，新生成 2 条 6–10 秒镜头并保存为：
   - `pilot-B-vc-test/raw/dog_shot2.mp4`（中近景侧脸：“我发誓，那罐金枪鱼真的长腿自己跑了！”）
   - `pilot-B-vc-test/raw/dog_shot3.mp4`（微俯拍委屈抬头：“菲姐你别这么看我……我领巾上那是草莓酱！”）
2. 将 `pilot-A/raw/dog_speak.mp4`（记为 `shot1`）与 `shot2`、`shot3` 拷贝或软链至工作目录，用 FFmpeg 抽纯音轨做 3 镜连播盲听：
   ```bash
   mkdir -p /Users/zhouhongli/my-projects/707-animal-apartment/research-lipsync-voice/pilot-B-vc-test/{raw,wav,vc,out}
   cd /Users/zhouhongli/my-projects/707-animal-apartment/research-lipsync-voice/pilot-B-vc-test

   ffmpeg -y -i ../pilot-A/raw/dog_speak.mp4 -vn -ar 48000 -ac 1 -c:a pcm_s16le wav/shot1_orig.wav
   ffmpeg -y -i raw/dog_shot2.mp4          -vn -ar 48000 -ac 1 -c:a pcm_s16le wav/shot2_orig.wav
   ffmpeg -y -i raw/dog_shot3.mp4          -vn -ar 48000 -ac 1 -c:a pcm_s16le wav/shot3_orig.wav
   ```
3. **记录指标**：① 3 条原声是否像同一只狗？② 有几条偷加了钢琴/背景乐？③ 中文是否全字正确？

#### Step 2（15 分钟）：硬测 Post-VC 等时换声能否保住口型与人味
- **零装包最快通道（推荐先跑，5 分钟出片）**：登录 [ElevenLabs Playground · Voice Changer](https://elevenlabs.io/app/voice-changer)（Free 档 10 分钟免费额度足够跑 20 轮）：
  1. 选定 1 个适合贤哥的固定中文男声 `voice_id`（后续 3 条严格用同一个）；
  2. 模型选 **`Voice Changer v2`**，参数强制锁定：**`Cadence = 0%`**（保严格等时）、**`Accent strength = 0%`**（保原中文口音）、勾选 **`Remove Background Noise`**（若某镜有钢琴声）；分别测 **`Expressive = Off`** 与 **`Expressive = On`** 两组对喜剧感的影响；
  3. 依次上传 `wav/shot1_orig.wav`、`shot2_orig.wav`、`shot3_orig.wav`，下载转换结果存为 `vc/shot1_vc.mp3`（或 `.wav`）、`shot2_vc`、`shot3_vc`。
- **可选开源对照组（若已配 Python 3.10 环境）**：
  1. 若某条有明显钢琴乐，先用 `audio-separator wav/shot1_orig.wav --model_filename model_bs_roformer_ep_317_sdr_12.9755.ckpt --single_stem Vocals` 剥离干净人声；
  2. 再运行 Seed-VC v2（**切记不要传 `--convert-style True`**，保持默认 CFM-only 等时路径）：
     `python inference_v2.py --source wav/shot1_vocal.wav --target wav/xiange_master_10s.wav --output vc/ --length-adjust 1.0 --diffusion-steps 30`
- **无损回封与 24fps 波形对照质检（重点排查 MP3 首部延迟）**：
  ```bash
  # 1) 检查转换前后精确时长差（目标差值 ≤ 0.04s）
  for f in wav/shot1_orig.wav vc/shot1_vc.*; do
    echo -n "$f -> "; ffprobe -v error -show_entries format=duration -of csv=p=0 "$f"
  done

  # 2) 无损保留原视频像素 (-c:v copy)，替换新音轨（若 MP3 有约 25ms 首部延迟，加 -af "atrim=start=0.025,asetpts=PTS-STARTPTS"）
  ffmpeg -y -i ../pilot-A/raw/dog_speak.mp4 -i vc/shot1_vc.mp3 \
    -map 0:v:0 -map 1:a:0 -c:v copy -ar 48000 -ac 2 -c:a aac -b:a 192k \
    out/shot1_postvc.mp4

  # 3) 生成上下拼接 24fps 波形质检版，逐帧核对爆破音“不/破/猫”与狗下颌开合是否对齐
  ffmpeg -y -i out/shot1_postvc.mp4 \
    -filter_complex "[0:v]scale=540:960[v];[0:a]aformat=channel_layouts=mono,showwaves=s=540x160:mode=line:rate=24:colors=cyan[w];[v][w]vstack=shortest=1[outv]" \
    -map "[outv]" -map 0:a:0 -c:v libx264 -crf 18 -c:a aac -b:a 192k \
    out/shot1_postvc_wavecheck.mp4
  ```

#### Step 3（5 分钟）：量化 Go / Pivot 拍板门禁

| 检验维度 | 通过标准（Go · 锁死 Top 1 管线） | 触发切换信号（Pivot · 转 Top 2 顺序 ①） |
| :--- | :--- | :--- |
| **1. 跨 3 镜音色统一性** | 3 条 Post-VC 音频连播，盲听 100% 认定为“同一只贤哥”，无跨镜换人感。 | 同一 `voice_id` 转换 3 条仍明显听出音色断层或金属电音。 |
| **2. 口型同步与爆破音对齐** | `shot1_postvc_wavecheck.mp4` 0.25× 慢放核验：`不是 / 破 / 猫` 唇颌开合与波峰起音偏差 **≤ 1 帧（41.7 ms）**，停顿处严格闭嘴。 | 换声后出现 > 2 帧（83 ms）局部错位，或清辅音被抹平导致“嘴动无声/声动嘴闭”。 |
| **3. 喜剧人味与去底乐净度** | 慌张吸气、卡顿停顿、嘴硬尾音保留 ≥ 85%；分离钢琴乐后无明显水下嗡鸣。 | 换声后丢失气口停顿变成“播音腔”，或分离残影导致严重电音。 |
| **4. Gemini 源声中文可用率** | 3 条中至少 2 条单次或 2 次内吐字全对（无错字/吞字）。 | 频繁错字吞字导致单句重抽超 3 次（此时 Post-VC 救不了错字，应直接转顺序 ① 先定配音）。 |

---

## 参考一手来源与官方文档索引

1. **Google Gemini API · Video & Gemini Omni 1.2 Flash 官方文档**（确认 Veo 3.1 Preview 下线、Omni 1.2 Flash 不支持音频输入/Voice Editing/参考视频忽略音轨）：  
   - [https://aistudio.google.com/docs/video](https://aistudio.google.com/docs/video)  
   - [https://aistudio.google.com/docs/omni](https://aistudio.google.com/docs/omni)
2. **Google Cloud · Veo 3.1 GA 官方模型文档**（确认 `Audio: Not supported`）：  
   - [https://docs.cloud.google.com/gemini/platform/models/veo/3-1-generate](https://docs.cloud.google.com/gemini/platform/models/veo/3-1-generate)
3. **火山方舟 · Doubao-Seedance 2.0 / 2.5 官方教程、提示词指南与价格表**（确认 2.0 音频参考 `◐` vs 2.5 完整支持 `◉`、`@音频1` 控音色、MOV/PCM 输出、480p Draft 与 720p 单价）：  
   - [https://docs.volcengine.com/docs/ark/seedance-2-5?lang=zh](https://docs.volcengine.com/docs/ark/seedance-2-5?lang=zh)  
   - [https://docs.volcengine.com/docs/ark/seedance-2-0-prompt-guide?lang=zh](https://docs.volcengine.com/docs/ark/seedance-2-0-prompt-guide?lang=zh)  
   - [https://docs.volcengine.com/docs/ark/model-pricing?lang=zh](https://docs.volcengine.com/docs/ark/model-pricing?lang=zh)
4. **火山引擎 · 即梦 OmniHuman 1.5 官方产品介绍与研究主页**（确认写实宠物图片+自定义音频驱动）：  
   - [https://docs.volcengine.com/docs/jimeng-ai/product-introduction?lang=zh](https://docs.volcengine.com/docs/jimeng-ai/product-introduction?lang=zh)  
   - [https://omnihuman-lab.github.io/v1_5/](https://omnihuman-lab.github.io/v1_5/)
5. **ElevenLabs Voice Changer（Speech-to-Speech）官方 API 与产品指南**（确认 v2 48 kHz 输出、`cadence_strength=0` 锁时长、`remove_background_noise`、`Expressive` 模式与 1,000 credits/分钟定价）：  
   - [https://elevenlabs.io/docs/api-reference/speech-to-speech/convert](https://elevenlabs.io/docs/api-reference/speech-to-speech/convert)  
   - [https://elevenlabs.io/docs/eleven-creative/playground/voice-changer](https://elevenlabs.io/docs/eleven-creative/playground/voice-changer)
6. **Seed-VC 官方 GitHub 仓库与源码核查**（确认 v1 `length_adjust=1.0` 与 v2 `convert_style=False` CFM 严格等帧、`convert_style=True` AR 破坏等长、Apple Silicon `requirements-mac.txt` 与 M4Singer 中文 `EVAL.md` 基准）：  
   - [https://github.com/Plachtaa/seed-vc](https://github.com/Plachtaa/seed-vc)  
   - [https://github.com/Plachtaa/seed-vc/blob/main/modules/v2/vc_wrapper.py](https://github.com/Plachtaa/seed-vc/blob/main/modules/v2/vc_wrapper.py)  
   - [https://github.com/Plachtaa/seed-vc/blob/main/EVAL.md](https://github.com/Plachtaa/seed-vc/blob/main/EVAL.md)
7. **`python-audio-separator`（BS-RoFormer / UVR5 / Demucs）官方 GitHub 仓库**（确认 Apple Silicon MPS + CoreML 加速支持）：  
   - [https://github.com/nomadkaraoke/python-audio-separator](https://github.com/nomadkaraoke/python-audio-separator)
8. **开源音频驱动视频模型源码与发布记录（MultiTalk / InfiniteTalk / LongCat-Video-Avatar 1.5 & 1.6）**：  
   - [https://github.com/MeiGen-AI/MultiTalk](https://github.com/MeiGen-AI/MultiTalk)  
   - [https://github.com/MeiGen-AI/InfiniteTalk](https://github.com/MeiGen-AI/InfiniteTalk)  
   - [https://github.com/meituan-longcat/LongCat-Video](https://github.com/meituan-longcat/LongCat-Video)
9. **Sync Labs 官方文档（确认排除动物）**：  
   - [https://sync.so/docs/models/lipsync](https://sync.so/docs/models/lipsync)
10. **可灵 Kling 开发者平台（`custom-voices` / `voice_list` / `element_list`）与阿里云百炼 Wan 2.5/2.6（`audio_url` / `wan2.6-r2v`）**：  
    - [https://app.klingai.com/global/dev](https://app.klingai.com/global/dev)  
    - [https://help.aliyun.com/zh/model-studio/](https://help.aliyun.com/zh/model-studio/)
