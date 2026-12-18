# 707 离线运营台

直接打开 [评论报告](report/comments.html)、[后台复盘](report/metrics.html)、[三渠道草案](report/drafts.html)。HTML 不加载外部资源。全程无登录、上传、排期、联网发送功能。

## 复现

在 studio/operations 下运行。Python 3.9+ 标准库，有成片时另需本机 ffprobe。

```sh
python3 -B ops.py > report/run.log
python3 -B checks.py > synthetic/tests.log
python3 -B ops.py --metrics synthetic/中文.csv --mapping synthetic/抖音.json --out synthetic/演练
```

默认读取相邻 research 与 preprod 的四份源表。可传 --comments、--metrics、--publish 更换输入，UTF-8（可带 BOM）或 GB18030 逗号 CSV。--out 指定 operations 下子目录，每次会覆盖同名输出，建议每批新建目录。异常退出请弃用该批输出。仅用可信本地文件，避免带评论身份、账号密钥或私密链接。

## 实测与解释

[本机运行记录](report/run.log) 中，6 部抖音作品各 10 条，按作品链接和可见顺位核对，60 条无整行重复。D04 三条不适与 D06 两条接梦境梗合计 3 次重复意译，顺位不同。仅限一次排序快照，不能跨次当评论 ID。13 类主标签中关系 8、认领 7、质疑 7。正 30、中 17、混 10、负 3。负向全在 D04，不能外推全剧。四个未命名计数位置不作解释。

targets.csv 对本批意译逐条另标对象，角色 20、作品 20、制作 9、未定 11。按作品链接、可见顺序、主标签、语气、评论意译顺序用竖线拼接后取 UTF-8 SHA256，改动或新增项自动归未定。复核时同时查报告末尾索引和原表。对象判断有主观性，未做双人一致性检验。原语气和标签原样汇总。下一集门垫实验的抽样和失败条件见评论报告，仅是预设阈值。

## 导入后台

真实模板目前零行。三平台均未拿到后台导出，示例列名没有经过后台验证。保留原始导出与定义截图，另存 CSV，ID 按文本保留前导零。每批选一种方式。

1. 复制 后台.csv，按统一字段填入，直接 --metrics 文件名。
2. 复制 synthetic 下对应平台 JSON，清掉全部模拟常量。columns 左侧填统一字段，右侧填实际 CSV 精确表头。constants 只填整批相同且已核实的口径或值。两者不得重叠。映射模式仅收录声明字段，无此列就删除可选映射。不同导出分开运行。

必填 platform（抖音、小红书、微信视频号）、account_alias、post_id、version、observed_at（带偏移 ISO 时间）、source（脱敏报表出处）、platform_definition（指标定义和归因范围）、denominator（逐项写明分母）、duration_s、views（播放次数）、scope（累计或新增）、start_h 与 age_hours（距发布起止小时）。累计从 0 起。平台、账号、作品、版本、窗口类型和起止、流量来源、分母与定义相同的记录，完全一致去重，冲突拒绝。不同窗口绝不求和。按相同定义、平台、流量来源、窗口和时长组比较，分界为 60、120、180 秒。缺失留空，不填零。

- 抖音重点核实播放与有效播放口径，保留 retention_3s、retention_5s 和曲线。
- 小红书单列 impressions、opens、saves。只有阅读或曝光且没有播放次数的表不能直接套入，先取得匹配作品与窗口的播放报表。
- 微信视频号区分分享次数和人数，follows 只填同窗归因新增，账号总粉丝不能代入。三平台的原生完播率 completion_rate 以小数或百分号输入。completed / completion_base 单独计算，需正分母。两套定义须人工比对。
- 数量为无千分位非负整数。平均观看秒 avg_watch_s 除片长，可因重播超过 1。播放数为正时，赞评藏转与关注各除播放再乘千，前四项齐全才合算互动。新增关注减 unfollows 得净增，缺项不推算。
- curve 格式如 `0:100%|1:95%|5:90%`，按秒递增，相邻下降至少 5 个百分点列两端镜头。retention_drop_s 可另填后台单秒点。默认仅匹配等电梯-plan、30 fps、123 秒计划表。实剪后用 --shots 定剪.csv --fps 30 --version 实际版号，入帧含、出帧不含。须自行核对时间线连续性和片版，区间内无法精确定位掉点。结合流量变化、剧情、声音和反例人工回看，记录 counter_evidence、next_test。

## 发布核对

复制 清单.csv，每集每平台一行，--episode 默认等电梯。原发布模板为空，草案沿用研究记录的三种标题和封面方向，正文与标签为试拟。门垫实验若执行，小红书封面也须改掉答案提示。未确认项不沿用示例值。

填写账号别名、version、master_file（本地 MP4/MOV）、master_hash（小写 SHA256）、cover_file、cover_brief、title、caption、tags、rights_source（逐项来源和授权凭据索引）、ai_disclosure（按实际生成内容填写并核对平台开关）。文件路径相对清单。核实后各自将 account_review、version_review、rights_review、preview_review、ai_review、authorization 填为“已确认”。mode 固定 dry-run，timezone 固定 Asia/Shanghai，scheduled_time 为未来带 +08:00 时间。人工核对平台历史和草稿后填写 readback_at，只有 remote_status 为“已核实未发布”且无 remote_id 和 permalink 才解除状态锁。未知状态先查回执，严禁直接重试。

仅检查当前表内重复、声明字段、文件存在、成片摘要和音视频流。不能证明历史完整、回读仍有效、封面合规、授权真实或成片质量。全部通过仍只供人工复核，永远不可发送。真实发布前仍需完整历史、定剪及封面、权利材料、账号与排期确认、平台人工预览和独立发布授权。

## 合成验证

[测试日志](synthetic/tests.log) 仅对应 synthetic 内夹具。100 次模拟播放下平均观看比例 0.5、计算完播率 0.4、每千播放四项互动 40、净增 -1。120 秒命中 S36，1 秒命中 S02。另测中文映射、零值、缺列、重复冲突、非数、累计与新增、同 ID 跨平台、无片与未知状态。未用真实成片或真实后台验证。
