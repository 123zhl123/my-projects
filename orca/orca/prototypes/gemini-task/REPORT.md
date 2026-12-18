# 第一阶段交付记录

分支：`zhouhongli/gemini-task-proto`，worktree：`/Users/zhouhongli/orca/workspaces/orca/gemini-task-proto`。未 push，未替换、停止、重启或重新安装正式 `/Applications/Orca.app`，未启动隔离 Orca 客户端。

## 窗口根因与修复

2026-12-14 本机 macOS 27.0，Gemini PID 6209，bundle ID `com.google.GeminiMacOS`。正式 CLI `computer list-windows --app com.google.GeminiMacOS --json` 正确返回 app 身份但 `windows: []`。这是正在运行且有窗口的进程，不是进程或 bundleId 匹配失败。

只读 AX 探针成功返回 `Gemini - Orca A01 任务执行`、`AXStandardWindow`、未最小化，AX 几何位置 `(1042,-1025)`、尺寸 `1594×870`；原生 `_AXUIElementGetWindow` 返回窗口 ID 1733。`AXWindowNumber` 属性不支持，但 Orca 已通过原生 identity 适配支持这种情况，所以这不是枚举失败的根因。

同一时刻 CoreGraphics 窗口 1733 为 layer 0、alpha 1、onScreen true、尺寸 `153×138`、sharingState 0。它通过了原来的尺寸、alpha 和层级筛选，却被 `WindowCapture.candidate` 的 `if sharing == 0 { return nil }` 丢弃；AX 关联发生在此筛选之后，没有机会救回这个窗口。

最小修复删除这一项共享状态过滤。共享状态保留为元数据；截图仍由既有 TCC/捕获流程控制，不把不可截图误认为不可自动化。用直接从修改后的生产源码提取的候选结构和函数，对实时 CG 数据运行只读 harness：恢复原过滤时输出 `[]`，修改后输出 `[1733]`。原生可执行文件构建通过。

正式应用没有加载 worktree 构建，故正式 CLI 仍返回旧行为；新 helper 的标准输入入口按安全设计拒绝直接启动，未绕过该限制。此次生产修复的验证范围是原生编译和实际 CG 数据候选对照，完整打包后 CLI 回归留待隔离签名客户端或后续正常安装验证。

另一个已观测差异是 CG 与 AX 窗口几何不一致；独立 Gemini 适配器直接操作 AX 控件，不使用 CG 坐标、全局键鼠或截图，因此第一阶段闭环不依赖这套不一致的几何。当前修复解决枚举遗漏，不宣称修复 Gemini 的所有截图/坐标路径。

## 原型内容与调用

`protocol.mts` 提供目录协议、随机 nonce、原子结果发布约定、身份/路径/文件校验；`runner.mts` 提供串行会话所有权、排他派发、状态迁移、超时及迟到结果对账；`GeminiAX.swift` 以后台 AX 选择/核对既有 Task、验证关联文件夹和 Neon、写入空草稿并通过 `send_button` 提交；`cli.mts` 提供 `worker-start/run/status/prompt` 和编排可消费的 JSONL 事件。

准确的现阶段调用是 `node orca/prototypes/gemini-task/cli.mts worker-start --agent gemini-task --explicit-gemini-task true --root DIR --task-title TITLE --spec-file FILE --model neon --effort high`，加 `--wait true --adapter BINARY --folder-name NAME` 可直接发送并等待。完整示例、退出码、手动恢复边界见 README。它还没有注册到正式 Orca Worker，不能使用计划中的 `orca orchestration worker-start --agent gemini-task`。

默认请求模型/档位是 `neon/high`，并要求调用者断言用户明确要求 Gemini 客户端 Task。模型菜单实测暴露 `4 Hydrogen`、`4 Neon`、`4 Carbon`，Neon 可通过 AX 选择；检查的模型菜单未暴露 High 控件。默认派发拒绝未核实档位；显式 `--allow-unverified-effort true` 才允许原型测试，结果事件始终标记 `effortVerified: false`，没有假称已切换 High。

未写入四个 Bot 的 SOUL.md。按用户指示，待准确 CLI 生效并验收后统一写入；README 已提供仅在明确点名 Task 模式时启动、默认请求 Neon High、不得静默降档的策略文本。

## 实测

经协调者转达用户明确许可，复用了现有 `Orca A01 任务执行` Task 和已关联目录，在 `/Users/zhouhongli/OrcaTaskCheck.Q71iqj5S/prototype-20yum1i6` 下创建隔离 spool；没有要求重新关联文件夹，也没有激活窗口或抢前台。旧样本没有被原型主动覆盖或清理，新增样本保留供复核。

- `live-one`：Gemini 使用本机 `python3`（`client:run_command`）读 `numbers.csv` 的 2、3、5，生成 `sum.txt=10`；匹配 id/nonce 的 `result.json` 返回 succeeded。
- `live-two`：复用同一 Task，读取上一单 `sum.txt`，本机 Python 计算两倍并生成 `doubled.txt=20`；匹配 id/nonce 的结果返回 succeeded，CLI 自动读取并输出终态。
- 第一单初始发送器按中文文案查找按钮失败，留下原草稿并保守标为 uncertain，没有自动重发；查明稳定标识 `send_button` 后，逐字核对原草稿并通过一次 AXPress 恢复。最终适配器已使用稳定标识。
- 第一单结果落盘后 UI 仍在收尾，第二单首次被 `stop_button` 预检查拦截，未填词或发送；确认该失败发生在提交前，才显式恢复该工单。最终实现区分适配器 `not_sent` 与 `delivery_uncertain`，前者回到 queued，后者只对账不重发。
- 两单实际运行在 Neon，High 未核实；测试显式使用未核实档位许可参数，不能据此声称 Neon High 端到端已验证。

## 检查

- 独立 TypeScript strict/noEmit 检查通过。
- Node 原生单元测试 2/2 通过：覆盖未提交预检查、投递不确定时不重发、nonce 拒绝、迟到结果、串行所有权、并发锁、路径穿越、符号链接及会话绑定。
- AX 适配器 Swift 类型检查和可执行文件编译通过；后台读树、模型选择、两次实际提交与结果读取通过。
- `swift build --package-path orca/native/computer-use-macos --product orca-computer-use-macos` 通过。
- `swift test --package-path orca/native/computer-use-macos` 已运行，因本机仅安装的 Command Line Tools 无法解析 `XCTest` 而未完成，不是测试通过。
- `pnpm check:changed --base=HEAD` 已运行并修复自身发现的格式/lint/类型断言问题；最终代码的 format、oxlint、changed-code quality、test file runners 通过，unit tests 阶段因本机 Bun 1.4.4 包缺少安装产物失败。原型自身的 Node 单元测试不依赖 Bun，已单独通过；完整 gate 不计为通过。
- 为复用现有依赖，worktree 使用真实 node_modules 根目录及依赖链接；pnpm 的自动依赖补齐曾尝试 Bun 安装失败，只停止了本 worker 自己启动的 pnpm 安装进程，未停止任何正式 Orca 进程。

## 后续验收

需要用户/协调者决定是否接受当前客户端的“Neon、High 未核实”限制，或提供能暴露 High 档位的客户端/入口。正式 Worker 接入还需增加 agent 注册、每 Bot 独立 Task/目录路由、持久事件接入与重启恢复；当前目录锁和 active 记录仅在同一 spool 内保证串行，不能保护多个 spool 同时操作同一个 Task。完成隔离签名客户端窗口枚举回归、补齐 Bun/XCTest 环境后重跑完整检查，再考虑正式安装和四 Bot SOUL.md 更新。
