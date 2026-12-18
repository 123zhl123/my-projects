# 707 离线后期验证

在 studio 目录执行 `sh editor/verify.sh`。使用 lab/sound-env、lab 现有 Kokoro 和 PATH 内 ffmpeg/ffprobe，不联网、不安装、不动共享环境。脚本以本集空模板为基准，预期拦下正式导出并返回 PASS。每次生成唯一运行目录，保留 editor/cache 与原目录结构。OTIO 引用本机绝对路径，迁移需重跑。

## 三镜试剪

在 studio 下直接运行。示例为动态测试图与排练对白，不能发布。

```sh
py=lab/sound-env/bin/python
"$py" -B editor/edit.py preview --range S02 S04 --takes editor/section-ponsqw_n/takes.csv --no-music
"$py" -B editor/edit.py preview --range S03 S03 --pre 68 --post 6 --takes editor/section-ponsqw_n/takes.csv --no-music
sh editor/verify.sh
```

- 两端镜号均包含，--pre 和 --post 为非负整数帧，默认零。加把手后只要求实际覆盖的镜头有素材，按相邻镜原入点取对应画面，片头片尾封顶。用真实清单替换 takes.csv 即可。音轨输入仍是全长 WAV，输出各轨用 48 kHz 样本精确截取。OTIO、同名外挂 SRT 和 coverage.csv 均从零计时。SRT 四舍五入至毫秒。full-reference 为全剧排练核对，manifest.json 中 dialogue 为全轨数据，section 为区间数据。
- section.cues 的 lost_head、lost_tail 单位为样本，needed_pre、needed_post 为从原区间边界起算的最少补帧数。section.cuts 标记切口两侧任一样本峰值高于 0.001 的分轨，过零点可能漏报。S02 单镜尾部截掉 18944 样本，补 12 帧可保全。S03 起剪会保留 S02 余音与字幕，向前补 68 帧可保全。
- --no-music 记录 none，与 --music 互斥。未选记录 undecided，允许预览，正式仍拦截。正式模式拒绝 --range。预览按所选最小源宽高向下取偶数像素的 9∶16 画布，最高 1080×1920，允许比例偏差低于 1.5% 并等比缩放补边。正式尺寸要求不变。实测本机 calibration-only.mp4 为 360×640，visual-test/input 三张 PNG 均为 941×1672，检查时未见真实 takes。图像尺寸不能推定生成视频尺寸。
- [三镜标定预览](preview-f4rh0tld/PREVIEW_S02-S04_26-273_360x640.mp4) 和 [字幕](preview-f4rh0tld/PREVIEW_S02-S04_26-273_360x640.srt) 取同一动态源 [26,97)、[97,158)、[158,273)，共 247 帧，360×640，音画均 8.233333 秒。WAV 与全轨对应区间逐样本相同。详见[检查清单](preview-f4rh0tld/manifest.json)、[各反例目录及 AAC 跨切相关系数](section-ponsqw_n/results.json) 与 [复跑记录](verify-rerun.log)。verify.sh 调用同目录 verify.py。

## 首轮全片实测

- [36 镜缺镜表](validate-p_gcn_h2/coverage.csv) 和 [时间线](validate-p_gcn_h2/707.otio) 共 3690 帧，30 fps，123 秒。当前未采用画面，空位用 Gap 表示。[正式拦截](final-x4qwj8kz/manifest.json) 缺 36 镜及确认的四条分轨。visual-test/takes 检查时为空。
- [逐句核对](validate-p_gcn_h2/dialogue.csv) 与 [外挂字幕](validate-p_gcn_h2/707.srt) 共 25 条。排练轨 5904000 样本，−17.30 LUFS，−2.00 dBTP。按起点抽取 48 kHz 轨的隔点样本，对照 24 kHz 源，最低相关系数 0.97199。S08b 归 S08，S02 跨切保留。
- [首次试音](dub-lr2epx3d/dub.csv) 0 命中，[移走一条索引后](restart/dub.csv) 24 命中，[复跑](dub-97jd07f9/dub.csv) 25 命中。另一次 S35 重录由 24194 变为 24530 样本，见 resume/dub.csv。相同参数不保证相同波形，当前按音频内容哈希保存，各版需听审和重新核时。
- [3 秒技术短片，含测试音](test-df56jk02/TECH_ONLY.mp4) 仅做标定。两段动态测试图分别从 30、24 fps 转出，各 45 帧。[检测结果](test-df56jk02/positive.json) 为 360×640、H264/AAC、90 帧，音画均 0 至 3 秒，−15.75 LUFS、−12.04 dBTP。逐镜首末帧缩图与源选段平均绝对灰度差均小于 0.07。
- [反例](test-df56jk02/negative.json) 拦下重复、短镜、纯黑冻结、错误哈希。另测错误横竖比、分辨率和时长。[原标定片](test-df56jk02/calibration.json) 327 帧，冻结区间 [0,26)、[97,158)、[273,327)，重复提示与冻结重合。

## 操作

从 studio 执行，下列 my-takes.csv 和分轨为后续实际提供的文件名示例。

```sh
py=lab/sound-env/bin/python
"$py" -B editor/edit.py validate
"$py" -B editor/edit.py dub
"$py" -B editor/edit.py validate --takes editor/my-takes.csv
"$py" -B editor/edit.py preview --takes editor/my-takes.csv
"$py" -B editor/edit.py final --takes editor/my-takes.csv --dialogue editor/dialogue.wav --room editor/room.wav --foley editor/foley.wav --music editor/music.wav
"$py" -B editor/edit.py qc --movie editor/待检.mp4
```

- validate 含接入、选段转码、校验和时间线。复制 preprod/takes-template.csv 表头，每版一行，shot_id 与 take_id 组合唯一，source_path 相对 studio 或绝对路径，source_sha256 可填入预期摘要。in_frame、out_frame 按源帧左闭右开，空值取全片。review 仅 use 入选，每镜一版。允许同源不重叠取段，按源文件 SHA256 与实际采用帧区间检测交集。takes.json 记录原生帧数、帧率、可用 30 fps 帧数、缺口、用量及哈希。实际截取选段前所需帧数，尾余不用。拒绝不规则时间戳、旋转和比例不合。visual-inventory.json 自动扫描 visual-test/takes，长度匹配不代表内容通过。
- 默认竖屏 1080×1920，横屏在各命令加 --landscape。preview 仅要求所选区间齐镜，输出带尺寸的 PREVIEW 文件。正式模式禁止放大，需明确指定对白、环境、拟音和音乐（明确 --no-music 时省略音乐），均为从零开始、48 kHz 等长 WAV，禁止原排练轨直接交付。各轨先自行调平，按单位增益相加，原视频声音弃用。仅通过后命名 707.mp4，失败的 CHECK.mp4 禁止交付。缺镜或 QC 失败退出码 2，输入异常退出码 1。qc 独立检查本集规格，源切点比对仅在合成时执行。
- dub 按 lines-v2.csv 的文字、voice_sid、speed 生成候选清单，delta_ms 为相对原字幕时长差。不会替换排练轨或人工录音。逐句波形核对只针对原排练轨，替换对白须人工核对口型与字幕。
- 当前 FFmpeg 缺 libass/drawtext，保留外挂 UTF-8 SRT，校验表文一致、中文、时段、无重叠、每条最多 20 字符、每秒最多 10 字符。未烧录。自动验证音画流起点误差不超过 1 ms、尾点不超过一帧，每帧 PTS 误差不超过 1 ms。内部混音门限 −20 至 −12 LUFS、真峰值不高于 −1 dBTP。
- 输出按 64×36 灰度检查，98% 以上像素低于 22 视作黑帧，连续至少 12 帧对锚帧平均差不超过 0.8 视作冻结，连续 15 帧完全相同序列重复报警。暗场和有意停顿可能误报，重编码、细微运动和近似循环可能漏检。切点检查取每镜首末帧 32×18 缩图，容差 4 灰阶。人工看片仍须核对动作、轴线、口型、拟音接触点、首尾听感、字幕字体与安全区、素材授权。尚未实测完整实拍合成。
