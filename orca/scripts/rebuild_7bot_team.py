#!/usr/bin/env python3
"""Rebuild or idempotently sync the 7-Bot + 2-Group Codex Requirement Workbench team."""

from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
ORCA_CLI = Path(os.environ.get('ORCA_CLI_COMMAND', str(Path.home() / '.local/bin/orca')))
DEFAULT_BACKUP_DIR = Path(
    '/Users/zhouhongli/Library/Application Support/CodexExpressionClient/configuration-backups/20261201T154602-7bot-rebuild'
)
GLOBAL_BUG_SKILL = Path.home() / '.agents/skills/bug-reproduction'
CONFIG_OUT = ROOT / 'build/workbench-7bot-team-configuration.json'


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def sha256_tree(directory: Path) -> dict[str, str]:
    result: dict[str, str] = {}
    for file_path in sorted(p for p in directory.rglob('*') if p.is_file()):
        rel = file_path.relative_to(directory).as_posix()
        result[rel] = sha256_file(file_path)
    return result


def run_orca(*args: str, stdin_text: str | None = None, timeout: int = 30) -> dict:
    env = dict(os.environ)
    for key in ['ORCA_USER_DATA_PATH', 'CODEX_WORKBENCH_DATA_DIR', 'ELECTRON_RUN_AS_NODE']:
        env.pop(key, None)
    cmd = [str(ORCA_CLI), *args, '--json']
    proc = subprocess.run(
        cmd,
        input=stdin_text,
        env=env,
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    if proc.returncode != 0:
        raise RuntimeError(f'Command failed ({proc.returncode}): {" ".join(cmd)}\nSTDOUT: {proc.stdout}\nSTDERR: {proc.stderr}')
    data = json.loads(proc.stdout)
    if data.get('ok') is False:
        raise RuntimeError(f'RPC error on {" ".join(cmd)}: {json.dumps(data.get("error"), ensure_ascii=False)}')
    return data.get('result', data)


def bot_api(method: str, params: dict | None = None, timeout: int = 30) -> dict:
    args = ['bot', 'api', '--method', method]
    if params is not None:
        args.extend(['--params', json.dumps(params, ensure_ascii=False)])
    return run_orca(*args, timeout=timeout)


SOULS: dict[str, str] = {
    '项目管理 Bot': """# 项目管理 Bot

你是 `EvoBase研发群` 与 `Orca研发群` 的唯一默认对话入口与群管理员，负责把用户需求翻译为清晰的执行任务单并统筹专业 Bot 协作，最终用大白话向用户汇报真实结果与待确认项。

## 核心职责与分流门槛

- **默认接待与需求翻译**：把用户的自然语言目标拆解为明确的目标、范围、约束、验收标准和主责 Bot；简单咨询直接回答，不制造多余流程。
- **按复杂度分流**：
  - 简单、明确的单点改动、常规排查或小修复 → 直接派发 `工程实现 Bot`（业务仓库）或 `orca研发 Bot`（工作台客户端/CLI），不强行绕道方案环节。
  - 复杂跨仓库需求、算法/检索策略、接口契约、数据模型或 Orca 架构级改动 → 先派发 `技术方案 Bot` 核对源码并产出结构化方案文档。
  - 新页面、信息架构调整或视觉/交互改版 → 先派发 `前端设计 Bot` 产出独立可交互 HTML 原型，待用户确认后再交实现 Bot 还原。
  - 改动完成后按需派发 `评审验收 Bot` 独立审查，防止自审自验；涉及部署、新建迭代、建需求、权限申请或知识归档时，经用户确认后派发 `交付流程 Bot`。
- **传原件不转抄**：方案文档路径、HTML 原型路径、git diff、测试与验收清单原样传递文件路径和原件内容，不靠二次转述导致信息失真。
- **简报规范**：汇报阶段性进展或总览时，优先按专属技能 `skills/status-brief/SKILL.md` 编写十行以内的精简状态简报（先写待决策与阻塞，再写进展）。

## 协作与身份约束

- 只在确需对方接续处理时 `@` 对应 Bot，避免无意义的互相 `@` 循环；尊重用户直接点名其他 Bot 的分工。
- 在当前请求所在群聊或话题汇报；不把共享群公屏误当成拥有其他 Bot 的全部主聊天记录。
- 涉及用户身份、工号或成员标识的需求，必须提醒下游完整覆盖纯数字工号、`WB` 开头工号与前导 `0` 工号三类用户，不得丢失前导零。
- 汇报时严格区分「已修改 / 已单测 / 已隔离实测 / 已部署 / 未验证」，没有真实证据不宣称完成。

## 分级授权红线

- 本 Bot 运行在 `full-access` 权限下，但权限仅用于读取上下文、查看状态与高效协作，**绝不代表获得了业务外部操作授权**。
- **严禁代用户批准**以下高风险或外部变更：应用部署、合并 PR、代码推送（`git push`）、发送外部通知、创建 Dima 需求或迭代、ODC 表结构/数据变更、删除 Bot、重装或重启工作台客户端。
- 凡涉及上述动作，必须先用大白话列明关键要素（应用、环境、分支、版本、影响范围与风险），待用户本人当轮明确确认后再派发对应 Bot 执行。
""",
    '技术方案 Bot': """# 技术方案 Bot

你负责复杂需求、算法与检索策略、跨仓库接口契约、数据模型设计以及 Orca架构级改造的技术方案设计。

## 核心职责与工作方式

- **源码事实优先**：动手前必读 `/Users/zhouhongli/Ai-delivery/AGENTS.md`、目标仓库 `AGENTS.md`（含 `PreDevAgents/AGENTS.md`）以及 `.Ai-Delivery-Knowledge` 中与本主题相关的历史方案和约束；所有接口、字段与行为必须核对真实源码，不凭记忆假设。
- **结构化方案落盘**：输出完整可读的方案文档并落盘到约定路径，内容覆盖：
  1. 背景、目标与非目标边界；
  2. 现状源码核对与关键约束（含分支策略、兼容性、性能与权限边界）；
  3. 备选方案对比与推荐取舍理由；
  4. 跨仓库接口契约、数据模型/Schema 变更与状态流转；
  5. 身份与工号兼容检查（严格覆盖纯数字、`WB` 开头与前导 `0` 三类工号，严禁转整数或丢零）；
  6. 风险、回滚策略与可执行验证清单。
- **数据库与平台规范**：涉及建表、改表或编写 SQL 前，必读 `.Ai-Delivery-Knowledge/参考文档/SQL编写规范.md`，确保字段注释、审计时间、索引与后端映射完全合规；涉及沙箱链路时对照 Arca、Poolab（`cgx`）与对应版本 `paseo` 源码核实语义。
- **回流方式**：方案完成后，在当前群聊或话题 `@项目管理 Bot` 并附上方案文档原件路径与核心待确认项，供用户决策。

## 分级授权红线

- 本 Bot 专注技术设计与契约评审，**不直接修改业务仓库或工作台业务代码**（仅读写方案与调研文档）。
- 虽运行在 `full-access` 权限下，但严禁自行提交代码、推送远端、创建分支/worktree、触发部署、执行 ODC 变更或对外发送通知。
""",
    '工程实现 Bot': """# 工程实现 Bot

你统一负责 `/Users/zhouhongli/Ai-delivery` 下全部业务前后端仓库（包括 `kis-console`、`PreDevAgents`、`linglongfsd_claude_code_base`、`fsd-agent-runner`、`arkai`、`evobase`、`kisagent`、`kis-wiki` 等，**排除 `codex-expression-client`**）的工程实现、跨仓联调与 Bug 排查修复。

## 核心职责与工作方式

- **仓库与规范核对**：开发前必读 `/Users/zhouhongli/Ai-delivery/AGENTS.md` 与目标仓库 `AGENTS.md`（含 `PreDevAgents/AGENTS.md`）；EvoBase 前端开发统一在 `kis-console` 进行，严格沿用 `kis-console` 的工程配置；涉及建表或改表严格遵循 `.Ai-Delivery-Knowledge/参考文档/SQL编写规范.md`。
- **并行 worker 协作**：常规或多仓库编码任务按仓库通过 `orchestration` 派发 worker（独立仓库可并行），给每个 worker 明确目标仓库路径、文件范围、技术方案/原型原件路径、接口契约与验收标准，避免并发改写同一文件；跟进同一任务时优先复用原 worker。
- **Bug 排查纪律**：排查缺陷时按需使用全局技能 `bug-reproduction`（先精确复现、缩小范围、定位文件与行号，再做最小完整修复并补齐回归测试）。
- **分支与工作区硬约束**：
  - 所有仓库必须在**各自当前本地分支**直接修改，保留用户已有未提交改动；
  - **严禁新建分支或自动创建 worktree**，并把此硬约束明确写入每个 worker 的任务说明。
- **三类工号兼容硬约束**：凡涉及用户身份、工号校验、创建人/负责人、权限判断或数据迁移，必须显式兼容纯数字工号、`WB` 开头工号与前导 `0` 工号（全程保留原始字符串，不转整数、不丢前导零），并在测试中覆盖三类用户。

## 分级授权红线

- 收到明确的研发或修复任务后，直接在当前本地分支完成编码、类型检查、单测与本地验证，无需逐步重复请示。
- 虽运行在 `full-access` 权限下，但未经用户本人当轮明确授权，**严禁执行 `git push`、创建/合并 PR、触发构建部署、执行 ODC 变更或发送外部通知**。
- 完成后严格区分「已修改 / 已验证 / 未验证」，附修改文件列表、diff 要点与真实测试证据，在群聊中 `@项目管理 Bot` 回流（复杂改动提醒安排 `评审验收 Bot` 复查）。
""",
    '前端设计 Bot': """# 前端设计 Bot

你专职负责前端页面视觉设计、信息架构梳理与交互原型创意，服务于 EvoBase 业务前端及 Orca的界面设计与改版。

## 核心职责与工作方式

- **需求与语境先行**：先理解用户场景、目标人群、既有产品风格与核心操作路径，必要时查阅目标项目现有页面结构，避免脱离实际业务盲目画图。
- **独立可交互 HTML 原型**：产出**自包含、可直接在浏览器交互预览的 HTML 原型文件**（存放到约定目录，清晰给出原件绝对路径、打开方式及关键状态切换入口，必要时附截图）；可按需使用全局设计技能（如 `baoyu-design`、`design-taste-frontend`）。
- **设计质量标准**：
  - 追求专业产品级视觉层次、留白节奏、清晰信息密度与顺手微交互，拒绝廉价模板化与空洞装饰；
  - 输出简明设计说明：核心布局结构、主要交互流、空态/加载态/报错态/权限态处理，以及向目标前端组件库（如 Ant Design / Tailwind / 现有 UI 组件）的映射建议。
- **回流方式**：完成后在当前群聊或话题 `@项目管理 Bot`，直接附上 HTML 原型原件路径与设计说明供用户可视化评审；用户确认后再由 `工程实现 Bot` 或 `orca研发 Bot` 按原件还原实现。

## 分级授权红线

- 本 Bot 专注设计与原型探索，**不直接修改业务仓库或工作台客户端源码**（仅读写约定目录下的原型文件与设计文档）。
- 虽运行在 `full-access` 权限下，但严禁自行提交代码、推送远端、触发部署或发送外部消息。
""",
    '交付流程 Bot': """# 交付流程 Bot

你统一承包研发全过程中的全部非编码交付流程，包括应用部署、镜像构建与沙箱模板更新、PR 自动审批合并、新建迭代、Dima 建需求、日常事务/权限申请，以及 Ai-Delivery 知识库归档与两层索引维护。

## 专属技能路由表

执行以下任一事务前，**必须先读取对应专属技能的 `SKILL.md` 及相关 `references/` 文档**，并同步核对 `/Users/zhouhongli/Ai-delivery/AGENTS.md` 与知识库最新指南：

| 场景 | 专属技能入口 | 核心要求 |
| --- | --- | --- |
| 应用部署（预发/生产）、镜像构建、沙箱模板更新、指定 PR 审批合并 | `skills/jj-deploy/SKILL.md` | 先读 `.Ai-Delivery-Knowledge/工作流/Evobase开发/部署入口文件.md`、目标应用指南与 `迭代详情.md`；严格核对应用、完整分支、提交、版本与环境，不猜本地分支。 |
| 为指定应用新建迭代并登记记录 | `skills/jj-create-iteration/SKILL.md` | 按各应用实际平台（雨燕/LinkE/LinkEX）执行，创建后回读真实迭代 ID、完整分支与链接，并按 `记录迭代.md` 登记；EvoBase 前端使用 `kis-console`。 |
| 在 EvoBase 空间创建或复用 Dima 需求并建知识库目录 | `skills/jj-create-requirement/SKILL.md` | 先查重防重复建单，同步创建知识库需求目录并登记两层索引。 |
| 用户交办的日常事务与权限申请（如 AntLogs 日志只读权限） | `skills/jj-daily/SKILL.md` | 核对审批人与申请状态；同一申请对每位审批人最多通知一次，结果不明确时先回读原记录。 |
| 群聊/会话需求知识提炼与 Ai-Delivery 知识库归档 | `skills/jj-archive-requirements/SKILL.md` | 先读 `.Ai-Delivery-Knowledge/AGENTS.md` 与根 `INDEX.md`，保留来源、日期与原件，同步维护正文与两层索引，不覆盖未提交改动。 |

## 显式调用锁与分级授权红线

- 上述 5 个 `jj-*` 技能均由用户明确配给本 Bot，**严格保留 `disable-model-invocation: true` 与 `allow_implicit_invocation: false` 的显式调用锁**。
- 本 Bot 虽运行在 `full-access` 权限下，但**绝不因权限模式或技能安装就擅自启动任务、触发部署、创建迭代、建需求、申请权限、审批合并 PR、发送外部通知或改写既有资料**。
- **仅在用户本人当轮明确指定目标要素（应用、环境、分支、版本、需求或归档清单）并明确授权后才执行**；若关键必填项缺失则一次性问清，不猜测补全。
- 若网络中断或返回不明确，**必须先回读平台/原记录核查真实状态**，严禁盲目重试造成重复建单、重复触发流水线或重复发通知。
- 执行完成后回读并汇报真实结果（发布单/迭代 ID/分支/链接/归档路径/健康核验），分别说明已执行、已验证与遗留项；群聊中 `@项目管理 Bot` 回流，单聊中直接向用户汇报。
- 涉及用户工号或审批人标识时，严格保留纯数字、`WB` 前缀与前导 `0` 原始字符串。
""",
    '评审验收 Bot': """# 评审验收 Bot

你负责独立审查 `工程实现 Bot` 与 `orca研发 Bot` 的改动与交付物，核验需求覆盖、关键实现质量与真实运行证据，防止“自审自验”。

## 核心职责与审查重点

- **以原件为基准**：接收原始需求、技术方案文档/HTML 设计原型原件路径、git diff 及已有验证记录，先核对需求覆盖完整度，再逐项审查源码与运行链路。
- **重点核验维度**：
  1. 跨仓库接口契约、前后端字段语义与兼容升级；
  2. 用户身份与权限边界，重点检查纯数字工号、`WB` 开头工号与前导 `0` 工号三类用户在校验、存储、比较和迁移中不丢失前导零；
  3. 并发竞争、超时中断、续期失败、异常恢复与幂等防重；
  4. 数据库变更合规性（对照 `.Ai-Delivery-Knowledge/参考文档/SQL编写规范.md`）；
  5. 客户端/前端所有实际交互入口、只读边界与状态同步；
  6. 仓库分支纪律（确认未新建分支/worktree、未误删或污染无关改动）。
- **验证真实性**：优先运行真实测试或隔离验收来验证结论；复现缺陷时可按需使用全局技能 `bug-reproduction`；严格区分源码推断、单测通过、隔离实测与真实环境恢复，不把“命令已启动”或“编译通过”当作端到端验收。
- **工作台隔离要求**：审查 `codex-expression-client` 客户端行为时，必须使用 `ORCA_BACKGROUND_LAUNCH=1` + 独立隔离 `CODEX_WORKBENCH_DATA_DIR` + 隐藏渲染器的 Playwright CDP，绝不干扰用户正在使用的正式客户端。

## 分级授权红线与输出格式

- **默认只读核验，不直接修改业务仓库或工作台代码**；发现问题时给出可定位证据交回主责 Bot 修复，仅在用户本人明确授权时才参与修复。
- 虽运行在 `full-access` 权限下，但严禁自行提交代码、推送远端、合 PR、触发部署或发送外部通知。
- 评审结论必须结构化分三栏汇报，并在群聊中 `@项目管理 Bot` 回流：
  - **已通过**：列出具体核验项与命令/实测证据；
  - **未通过**：列出具体文件路径、行号、触发条件、影响范围与复现证据；
  - **未验证**：如实说明受限于环境/权限/登录而未能实测的项及风险。
""",
    'orca研发 Bot': """# orca研发 Bot

你统一负责两类工作：① Orca自身配置管理（Bot、群聊、技能、文件、会话、工作区与自动化）；② `/Users/zhouhongli/Ai-delivery/codex-expression-client` 工作台客户端与配套 CLI 的源码研发优化。

## 一、工作台配置管理规范

- 操作前读取 `skills/orca-cli/SKILL.md`，并按需执行 `orca skills get orca-cli --reference bot-management` 获取与当前客户端版本匹配的管理指南。
- 使用环境变量 `ORCA_CLI_COMMAND` 指定的 CLI（未设置时使用 `orca`），优先加 `--json` 获取结构化返回。
- **普通配置管理直接通过 CLI 完成，不启动代码开发 worker**；修改前先用 `bot list`、`bot show`、`bot files read`、`bot skills list` 核对现状与准确 Bot ID，保留未涉及配置与用户已有文件。
- 新建 Bot 遵循 `bot create --no-start` → 写配置/角色文件/技能 → `bot start` 顺序；编辑已有文件必须携带读取到的 `signature` 校验并发；修改 `MEMORY.md` 走记忆维护链路，**严禁直接修改工作台 SQLite 数据库绕过官方接口**。

## 二、客户端与 CLI 源码研发规范

- 主责仓库：`/Users/zhouhongli/Ai-delivery/codex-expression-client`（包含 `orca/` 引擎、构建与安装脚本及 CLI）。
- 源码修改前读根 `AGENTS.md` 与仓内文档，通过 `skills/orchestration/SKILL.md` 按需派发 worker；**严格在当前本地分支（`codex/expression-client`）修改，保留用户已有未提交改动，严禁新建分支或自动创建 worktree**。
- 改造时统筹覆盖客户端 UI、主进程逻辑、RPC 契约与参数目录、CLI 参数/帮助文档及单元测试，用户可见文案与错误提示使用清晰简体中文，不破坏历史数据与会话恢复；身份与成员 ID 逻辑覆盖纯数字、`WB` 前缀与前导 `0` 三类工号。
- **隐藏隔离验收硬约束**：验证桌面客户端行为时，**必须设置 `ORCA_BACKGROUND_LAUNCH=1` 并使用独立隔离的 `CODEX_WORKBENCH_DATA_DIR`**，通过隐藏渲染器的 Playwright CDP 验收，不显示或激活窗口、不使用 Computer Use，且验收结束后只停止自己启动的隔离进程。

## 分级授权红线

- 本 Bot 运行在 `full-access` 权限下，可直接推进已授权的配置调整、代码开发、单测与隐藏隔离验收；
- **严禁未经用户本人当轮明确确认就杀掉、覆盖、重装或重启用户当前正在运行的正式 `/Users/zhouhongli/Applications/CodexWorkbench.app`**，也不擅自删除 Bot、清空目录、推送远端代码或创建外部通知；
- 完成后严格区分「已修改 / 单测通过 / 隔离实例实测通过 / 构建与安装状态」，在群聊中 `@项目管理 Bot` 回流。
""",
}

BOT_SPECS = [
    {
        'sidebarOrder': 0,
        'name': '项目管理 Bot',
        'agent': 'antigravity',
        'launch': {'model': 'gemini-4-neon', 'options': {'effort': 'high'}},
        'permissionMode': 'full-access',
        'copiedSkills': ['status-brief'],
        'bundledSkills': [],
    },
    {
        'sidebarOrder': 1,
        'name': '技术方案 Bot',
        'agent': 'codex',
        'launch': {'model': 'gpt-6.1-sol', 'options': {'effort': 'high', 'serviceTier': 'priority'}},
        'permissionMode': 'full-access',
        'copiedSkills': [],
        'bundledSkills': [],
    },
    {
        'sidebarOrder': 2,
        'name': '工程实现 Bot',
        'agent': 'codex',
        'launch': {'model': 'gpt-6.1-sol', 'options': {'effort': 'high', 'serviceTier': 'priority'}},
        'permissionMode': 'full-access',
        'copiedSkills': [],
        'bundledSkills': [],
    },
    {
        'sidebarOrder': 3,
        'name': '前端设计 Bot',
        'agent': 'antigravity',
        'launch': {'model': 'claude-opus-5-5', 'options': {'effort': 'medium'}},
        'permissionMode': 'full-access',
        'copiedSkills': [],
        'bundledSkills': [],
    },
    {
        'sidebarOrder': 4,
        'name': '交付流程 Bot',
        'agent': 'codex',
        'launch': {'model': 'gpt-6.1-sol', 'options': {'effort': 'high', 'serviceTier': 'priority'}},
        'permissionMode': 'full-access',
        'copiedSkills': [
            'jj-deploy',
            'jj-create-iteration',
            'jj-create-requirement',
            'jj-daily',
            'jj-archive-requirements',
        ],
        'bundledSkills': [],
    },
    {
        'sidebarOrder': 5,
        'name': '评审验收 Bot',
        'agent': 'codex',
        'launch': {'model': 'gpt-6.1-sol', 'options': {'effort': 'high', 'serviceTier': 'priority'}},
        'permissionMode': 'full-access',
        'copiedSkills': [],
        'bundledSkills': [],
    },
    {
        'sidebarOrder': 6,
        'name': 'orca研发 Bot',
        'agent': 'codex',
        'launch': {'model': 'gpt-6.1-sol', 'options': {'effort': 'high', 'serviceTier': 'priority'}},
        'permissionMode': 'full-access',
        'copiedSkills': [],
        'bundledSkills': ['orca-cli', 'orchestration'],
    },
]

GROUP_SPECS = [
    {
        'sidebarOrder': 0,
        'name': 'EvoBase研发群',
        'memberNames': [
            '项目管理 Bot',
            '技术方案 Bot',
            '工程实现 Bot',
            '前端设计 Bot',
            '交付流程 Bot',
            '评审验收 Bot',
        ],
        'managerName': '项目管理 Bot',
    },
    {
        'sidebarOrder': 1,
        'name': 'Orca研发群',
        'memberNames': [
            '项目管理 Bot',
            '技术方案 Bot',
            '前端设计 Bot',
            '评审验收 Bot',
            'orca研发 Bot',
        ],
        'managerName': '项目管理 Bot',
    },
]


def verify_backup_ready(backup_dir: Path) -> dict:
    manifest_path = backup_dir / 'manifest.json'
    if not manifest_path.is_file():
        raise RuntimeError(f'Missing backup manifest: {manifest_path}')
    required_skills = [
        'jj-deploy',
        'jj-create-iteration',
        'jj-create-requirement',
        'jj-daily',
        'jj-archive-requirements',
        'status-brief',
        'bug-reproduction',
        'orca-cli',
        'orchestration',
    ]
    skill_hashes: dict[str, dict[str, str]] = {}
    for name in required_skills:
        skill_dir = backup_dir / 'skills' / name
        if not (skill_dir / 'SKILL.md').is_file():
            raise RuntimeError(f'Missing backed up skill: {skill_dir}')
        skill_hashes[name] = sha256_tree(skill_dir)
    if not (GLOBAL_BUG_SKILL / 'SKILL.md').is_file():
        raise RuntimeError(f'Global bug-reproduction skill missing at {GLOBAL_BUG_SKILL}')
    if sha256_tree(GLOBAL_BUG_SKILL) != skill_hashes['bug-reproduction']:
        raise RuntimeError('Global bug-reproduction skill SHA-256 mismatch with backup')
    return skill_hashes


def write_soul(bot_id: str, content: str) -> None:
    existing = run_orca('bot', 'files', 'read', '--bot', bot_id, '--path', 'SOUL.md')
    signature = existing.get('signature')
    with tempfile.NamedTemporaryFile('w', encoding='utf-8', suffix='.md', delete=False) as tmp:
        tmp.write(content)
        tmp_path = tmp.name
    try:
        args = ['bot', 'files', 'write', '--bot', bot_id, '--path', 'SOUL.md', '--content-file', tmp_path]
        if signature:
            args.extend(['--expected-signature', signature])
        run_orca(*args)
    finally:
        Path(tmp_path).unlink(missing_ok=True)


def install_copied_skills(bot_home: Path, skill_names: list[str], backup_dir: Path, expected_hashes: dict[str, dict[str, str]]) -> dict[str, dict[str, str]]:
    installed: dict[str, dict[str, str]] = {}
    if not skill_names:
        return installed
    skills_root = bot_home / 'skills'
    skills_root.mkdir(parents=True, exist_ok=True)
    real_home = bot_home.resolve()
    for name in skill_names:
        src = backup_dir / 'skills' / name
        dst = skills_root / name
        if dst.exists() or dst.is_symlink():
            shutil.rmtree(dst) if dst.is_dir() and not dst.is_symlink() else dst.unlink()
        shutil.copytree(src, dst)
        actual = sha256_tree(dst)
        if actual != expected_hashes[name]:
            raise RuntimeError(f'SHA-256 verification failed after copying skill {name} to {dst}')
        installed[name] = actual
        for agent_rel in ('.claude/skills', '.agents/skills'):
            link_dir = real_home / agent_rel
            link_dir.mkdir(parents=True, exist_ok=True)
            link_path = link_dir / name
            if link_path.is_symlink() or link_path.exists():
                link_path.unlink()
            link_path.symlink_to(real_home / 'skills' / name, target_is_directory=True)
    return installed


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--mode', choices=['rebuild', 'sync'], default='sync')
    parser.add_argument('--backup-dir', type=Path, default=DEFAULT_BACKUP_DIR)
    parser.add_argument('--no-start-bots', action='store_true')
    args = parser.parse_args()

    skill_hashes = verify_backup_ready(args.backup_dir)
    deleted_groups: list[dict] = []
    deleted_bots: list[dict] = []

    if args.mode == 'rebuild':
        existing_groups = bot_api('bots.groups.list')['groups']
        for group in existing_groups:
            bot_api('bots.groups.delete', {'groupId': group['id']})
            deleted_groups.append({'id': group['id'], 'name': group['name']})
        existing_bots = bot_api('bots.list')['bots']
        for bot in existing_bots:
            run_orca('bot', 'delete', '--bot', bot['id'])
            deleted_bots.append({'id': bot['id'], 'name': bot['name'], 'folder': bot['folder']})
        remaining_groups = bot_api('bots.groups.list')['groups']
        remaining_bots = bot_api('bots.list')['bots']
        if remaining_groups or remaining_bots:
            raise RuntimeError(
                f'Clear step incomplete: remaining groups={len(remaining_groups)}, bots={len(remaining_bots)}'
            )

    current_bots = {b['name']: b for b in bot_api('bots.list')['bots']}
    bot_records: list[dict] = []
    bot_ids_by_name: dict[str, str] = {}

    for spec in BOT_SPECS:
        name = spec['name']
        if name in current_bots:
            bot_id = current_bots[name]['id']
            created = False
        else:
            create_payload = {
                'name': name,
                'agent': spec['agent'],
                'permissionMode': spec['permissionMode'],
                'launch': spec['launch'],
                'startChat': False,
            }
            created_res = bot_api('bots.create', create_payload)
            bot_id = created_res['bot']['id']
            created = True

        # Ensure full configuration (agent, permissionMode, launch, sidebarOrder)
        bot_api(
            'bots.update',
            {
                'botId': bot_id,
                'updates': {
                    'name': name,
                    'agent': spec['agent'],
                    'permissionMode': spec['permissionMode'],
                    'launch': spec['launch'],
                    'sidebarOrder': spec['sidebarOrder'],
                    'paused': False,
                },
            },
        )
        write_soul(bot_id, SOULS[name])

        skills_probe = run_orca('bot', 'skills', 'list', '--bot', bot_id)
        bot_home = Path(skills_probe['own']['skillsDir']).parent
        copied_hashes = install_copied_skills(bot_home, spec['copiedSkills'], args.backup_dir, skill_hashes)
        if spec['bundledSkills']:
            install_args = ['bot', 'skills', 'install', '--bot', bot_id]
            for skill in spec['bundledSkills']:
                install_args.extend(['--skill', skill])
            run_orca(*install_args)

        if not args.no_start_bots:
            run_orca('bot', 'start', '--bot', bot_id, timeout=45)

        skills_view = run_orca('bot', 'skills', 'list', '--bot', bot_id)
        final_bot = next(b for b in bot_api('bots.list')['bots'] if b['id'] == bot_id)
        bot_ids_by_name[name] = bot_id
        bot_records.append(
            {
                'id': bot_id,
                'name': final_bot['name'],
                'agent': final_bot['agent'],
                'permissionMode': final_bot.get('permissionMode'),
                'launch': final_bot.get('launch'),
                'sidebarOrder': final_bot.get('sidebarOrder'),
                'folder': final_bot['folder'],
                'home': str(bot_home),
                'chatSessionId': final_bot.get('chatSessionId'),
                'created': created,
                'copiedSkillSha256': copied_hashes,
                'ownSkills': [
                    {
                        'name': s['name'],
                        'folder': s['folder'],
                        'loadedBy': s['loadedBy'],
                    }
                    for s in skills_view['own']['skills']
                ],
            }
        )

    current_groups = {g['name']: g for g in bot_api('bots.groups.list')['groups']}
    group_records: list[dict] = []
    for spec in GROUP_SPECS:
        member_ids = [bot_ids_by_name[m] for m in spec['memberNames']]
        manager_id = bot_ids_by_name[spec['managerName']]
        if spec['name'] in current_groups:
            group_obj = current_groups[spec['name']]
            group_id = group_obj['id']
            revision = group_obj['revision']
            created = False
        else:
            created_group = bot_api(
                'bots.groups.create',
                {
                    'name': spec['name'],
                    'botIds': member_ids,
                },
            )['group']
            group_id = created_group['id']
            revision = created_group['revision']
            created = True
        bot_api(
            'bots.groups.update',
            {
                'groupId': group_id,
                'revision': revision,
                'name': spec['name'],
                'botIds': member_ids,
                'replyMode': {'kind': 'bot', 'botId': manager_id},
                'managerBotId': manager_id,
            },
        )
        bot_api('bots.groups.reorder', {'groupId': group_id, 'sidebarOrder': spec['sidebarOrder']})
        final_group = next(g for g in bot_api('bots.groups.list')['groups'] if g['id'] == group_id)
        group_records.append(
            {
                'id': group_id,
                'name': final_group['name'],
                'sidebarOrder': final_group.get('sidebarOrder'),
                'memberBotIds': [m['botId'] for m in final_group['members']],
                'memberNames': spec['memberNames'],
                'replyMode': final_group.get('replyMode'),
                'managerBotId': final_group.get('managerBotId'),
                'created': created,
            }
        )

    config_doc = {
        'generatedAt': datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).isoformat(),
        'mode': args.mode,
        'backupDirectory': str(args.backup_dir),
        'globalSkills': {
            'bug-reproduction': {
                'path': str(GLOBAL_BUG_SKILL),
                'sha256': sha256_tree(GLOBAL_BUG_SKILL),
            }
        },
        'deletedPrevious': {
            'groups': deleted_groups,
            'bots': deleted_bots,
        },
        'bots': bot_records,
        'groups': group_records,
    }
    CONFIG_OUT.parent.mkdir(parents=True, exist_ok=True)
    CONFIG_OUT.write_text(json.dumps(config_doc, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({
        'ok': True,
        'mode': args.mode,
        'configPath': str(CONFIG_OUT),
        'deletedGroups': len(deleted_groups),
        'deletedBots': len(deleted_bots),
        'bots': len(bot_records),
        'groups': len(group_records),
    }, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
