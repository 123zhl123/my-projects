# 第二阶段交付

分支 `zhouhongli/gemini-task-proto`，未合入 master、未 push、未修改四个 Bot 的 SOUL.md，未覆盖、重启或停止正式 `/Applications/Orca.app`。

## 实现与命令

正式 RPC 注册 `--agent gemini-task`，接入现有 Run/Task/Dispatch、重试、读状态/结果及原子完成回执；独立原型执行代码已迁入正式源目录。主进程恢复只监控结果，不重发；用户级持久会话租约跨 spool/profile 串行保护，只有确认旧 PID 不存在才回收进程租约。结果仍须匹配请求 id/nonce，超时或取消不清除未完成预留。

默认/显式 `neon/high` 均放行，保留当前 Neon，切换时精确选择 4 Neon，独立 High 未核实如实记录为 `effortVerified:false`。窗口漏枚举的 sharingState 修复保留。AXPress 实测可返回失败但已经触发异步切换，因此改为单次操作后检查窗口标题/菜单目标，避免重复点击。模型菜单可能仍在开关过渡期，只有内容实际出现才判断选择成功，已有 Neon 时不反复开关菜单。

准确调用（本机已有 workspace/Task/文件夹授权）：

```sh
orca orchestration worker-start --environment local \
  --agent gemini-task --model neon --effort high --worktree current \
  --spec-file /absolute/task.md \
  --gemini-task-root /absolute/associated-folder/spool \
  --gemini-task-title 'Orca A01 任务执行' \
  --gemini-folder-name associated-folder \
  --gemini-result-timeout-ms 600000 --gemini-allow-foreground --json
```

`--gemini-allow-foreground` 为明确授权的可选开关，允许 Gemini 激活并关闭“用量限额”设置窗口用于恢复；省略时默认后台，适合用户独占一块显示器时显式开启。不会移动窗口或显示器。`--task-title` 与 Gemini 会话标题是两个参数，不要混用。只热刷旧版 CLI 不足以安装本功能：须同时更新匹配主进程和 native helper；运行时有 capability 检查，旧主进程会明确拒绝。

`worker-show/read --dispatch ID` 对账与读取，`worker-stop` 尝试核对最新用户指令后 AX 取消；即使按钮已确认，也不谎称本地子进程全退出，无法证明时返回 stop_unknown，匹配的迟到结果可继续结算。当前支持本机 macOS、现有工作目录、显式连续 worker-start 复用 Task；不支持 SSH/WSL、--on、直接新建 worktree、终端复用/keep-open 或用普通消息隐式发起下一单。详见 docs/gemini-task-workers.md。

## 真实验证

在用户授权的新目录 `/Users/zhouhongli/OrcaTaskCheck.Q71iqj5S/phase2-final-ljlsuamz`，未改旧样本。隔离客户端使用独立 CODEX_WORKBENCH_DATA_DIR 和 ORCA_BACKGROUND_LAUNCH=1；测试只停止自己的隔离进程。

- 标准派发首轮出现可证明未发送的模型菜单过渡错误，按原 Task 的 --retry-of 重试后成功：`ctx_91e52e963405` 用本机 Python 计算 4+7+9，写 sum.txt=20，匹配结果 succeeded。
- 默认模型/effort的第二单 `ctx_07bb89cbfceb` 复用同一 Task，写 doubled.txt=40；ready 后重启隔离客户端（27115→29256），恢复后只对账，结果 succeeded，Run 邮箱各有一条对应 worker_done，无重复结算。
- 停止测试 `ctx_fab6e47c84e0`：最新用户指令尚不足以证明所有权，AX 取消被拦截，标准 worker-stop 返回 stop_unknown；随后 Gemini 自行生成缺输入 blocked 结果，worker-show 将其结算为 failed。没有写入伪造结果或自动重发；测试预留已有合法结果，可供下一单正常接手。
- 前期后台切换失败同时涉及另一会话/“用量限额”窗口和 AX 回执时序；在授权前台恢复后，确认 AX 返回失败仍可能实际切换，修复采用目标状态确认。未以“点击返回成功”作为任务完成标准。

## 检查与限制

受影响协议/状态机/真实 SQLite 结算和重启测试 5/5 通过；CLI 类型检查与 CLI 构建通过（5,069 文件）；主进程/预加载/renderer 构建通过；两个 Swift product 编译通过。主进程完整类型检查只剩既有 lightweight-agent-persistence.test.ts 对 cfuse 的两处类型不匹配；排除该无关既有测试的主进程项目检查通过。Swift XCTest 环境仍缺少 XCTest，未计为通过。

完整 check:changed 已运行：unit tests 通过；仓库全局类型/本地化/多个 ratchet 基线已有漂移，不能宣称完整 gate 全绿，详见本机 /tmp/gemini-final-gate.log。自身 lint/质量问题已修复并复检。Bun 1.4.4 已仅补齐到 worktree 的忽略依赖目录，未更改 package/lockfile。

根 .gitignore 的 runtime/ 规则导致独立检出缺失数千基线文件；只为构建从原检出补回忽略文件，未修改原检出。实际修改的五个 runtime 接入文件强制纳入 Git，其他恢复文件不在交付 diff 中；干净 checkout 若同样缺失源码，必须先还原 orca-source.json 所指源码树。这也是全局检查基线漂移的环境背景，不能用修改无关基线来掩盖。

## 文件清单

- `src/shared/gemini-task/`：目录协议、会话租约、runner、状态边界测试。
- `src/main/gemini-task/`：native transport、正式启动、监控/恢复/停止、持久配置与原子结算及测试。
- `src/main/runtime/rpc/methods/orchestration/worker/`：worker-start-method、worker-control、worker-local-output、stop/single-worker-stop；`src/main/runtime/orchestration/db/runtime-orchestration-database-access.ts`：启动恢复。
- CLI worker-launch-handler、worker-agent-views、orchestration-worker-specs；共享 worker-start 参数与 runtime capabilities。
- native Swift Package、新 OrcaGeminiTaskMacOS/main.swift、原窗口枚举 main.swift、macOS native build 脚本。
- docs/gemini-task-workers.md、原型历史 README/REPORT 与本报告。
