---
name: orchestration
description: >-
  Run work in separate Orca worker agents and get their results back. Use when
  the user invokes /orchestration, asks for Orca workers or supervision
  (monitor, task DAGs, ask/reply, decision gates), or asks to split,
  parallelize or fan out code changes across agents, worktrees or branches;
  use Orca workers for those. Also use when the work needs a different agent
  (such as Codex from Claude) or its own Orca workspace: "Have Codex (or
  Claude) review this and report back" means an Orca worker of that agent.
  Also use when you are a dispatched worker (a prompt with Task and Dispatch
  IDs: ask, worker_done). Also use Orca workers for read-only analysis,
  reviews, or design when the user wants another model's perspective or wants
  to follow or join the worker chat directly; otherwise quick local searches
  and reads in your workspace can stay with your own subagents. Use `orca-cli` to hand work off
  with nothing expected back ("hand off", "handover", "give this to another
  agent", "another worktree"), and for terminal control, shell commands,
  worktree management, and reading or waiting on terminals.
---

# Orca orchestration

If your prompt has a preamble with Task and Dispatch IDs, you are a worker:
follow the preamble. To ask your coordinator, run `ask`, then end your turn;
Orca wakes you with the answer. To hand work off with nothing back, use `orca-cli`.
When you report your effort, take it from the dispatch's `--effort` or your process
argv, not from a numeric `reasoning_effort`: that number is not on a 0–100 scale
(claude-opus-5-5: low=5, medium=10, high=15, xhigh=40).

## Recipe

`ORCA` stands for the executable you used to run `skills get`; type it in its
place and use it for every command.

Write multiline text to a file with your file tool, then pass that file: --body-file, --spec-file, git commit -F, gh ... --body-file.
Never use heredocs (<<) or here-strings (<<<); they can hang the shell.
If send, reply or worker-start fails, do only what the CLI prints and keep that file unchanged. Never retry on your own or with a new ID.

```text
ORCA orchestration worker-start --environment local --spec "<task>" --worktree current --agent <agent>
```

`--environment local` keeps a command on this machine's Orca whatever
`ORCA_ENVIRONMENT` or a pairing code in your shell selects. Put it on every
start you mean to run here, and on the commands that create or list that
Run's Tasks and workers (`run-create`, `task-create`, `task-list`,
`worker-list`) so they reach the same Orca; a start on a paired server takes
`--on <server>` instead.

`<agent>` is an Orca agent id: follow the user's explicit choice first, then
any default configured in your `SOUL.md`, else the agent you are running as
when the worker shares your execution host. Otherwise, such as a different
SSH/WSL host or `--on`, ask the user. `worker-start` does not check that the
CLI is installed; a missing one fails as an `agent_readiness` timeout.

- Start independent workers at the same time, up to about 4 at once, and
  start the rest as those return. Separate tool calls often run one after
  another, so start each group from one shell command: load
  `references/parallel-start.md` for the POSIX and PowerShell forms.
  Then **end your turn**. "Report back" and
  "tell me when it's done" still mean end your turn; Orca wakes you and you
  report then.
- If a receipt has `next`, follow it. When Orca has nothing for you, end your
  turn.
- `--worktree current` uses your workspace, and `--worktree path:<repoPath>`
  targets an existing local repository checkout in place without creating a
  new branch or worktree. **From a Bot home chat (`folder:...`), never pass
  `--worktree current` for an independent worker**: it places the worker
  inside the Bot's home folder workspace (polluting the Bot's chat list, and
  causing `--agent gemini-task` to fail with `repo_not_found`); pass a
  concrete project checkout (`--worktree path:<repoPath>` or
  `--worktree new-child --repo id:<repoId>`), or the user's home workspace
  (`--worktree path:$HOME`) when no project repo applies. Follow the user's instructions and any repository
  or `SOUL.md` branch rules when deciding whether to reuse a checkout or
  create a new worktree: `--worktree new-child --name <short-name>` nests it
  under yours, and `--worktree new-top-level --repo id:<repoId> --name <short-name>`
  creates one with no parent (`ORCA repo list --json` gives the id). If
  nothing needs to come back to you (the user will work in those chats),
  don't start workers; per workspace run
  `ORCA worktree create --name <name> --no-parent --agent <agent> --prompt "<brief>" --json`
  and end your turn.
- Pick the machine before you start when the user named another machine for
  this project, now or earlier in this Run, when the work is for another
  project, or when your workspace has no project: load
  `references/placement-and-remote.md` ("Which machine"). Otherwise your
  current workspace's project runs where you are, with no host check.
- Pass `--model` (and `--effort` when applicable) when the user named one or
  your `SOUL.md` specifies a default for that task type; otherwise omit it.
- Only use `--agent gemini-task` when the user explicitly asks for the Gemini
  desktop client's Task mode (default `--model carbon --effort high`; any
  non-empty `--model` dynamically matches Gemini's model menu, or `current` to
  keep the active model). Load `references/gemini-task.md` first for slot-pool
  auto-routing (`ORCA orchestration gemini-slots --json`), FIFO queueing,
  worktree placement, and `--gemini-reuse-dispatch` follow-ups.
- If `worker-start` fails, do not rerun it; read `failedStage` and load
  `references/recovery-and-cleanup.md`.
- To talk to a worker, use
  `ORCA orchestration send --to dispatch:<dispatch_id> --subject "<topic>" --body "<message>"`
  in any state: a working worker gets it when its current turn ends; a finished
  or closed one gets it as a follow-up Task and reports with `worker_done` (do
  not pass `--on` for a Dispatch follow-up). The receipt says which.
  If a legacy paired-server attachment refuses `send` with `dispatch_inactive`,
  start new work there with `worker-start --on <server>` (load
  `references/placement-and-remote.md` first).

Never:

- Poll or run watch scripts: a script's plain `check` takes your mail, so it is
  hidden from you and Orca has nothing to wake you with. Orca wakes you.
- Steer or read through a worker's terminal: a worker may be a chat with none.
  Use `send` to steer and
  `ORCA orchestration worker-read --dispatch <dispatch_id>` to read its recent
  output; both work for every worker.
- Make checkouts yourself; let `worker-start` create a worker's workspace.

## When Orca wakes you

- In a chat, each message arrives whole as its own message: act on it. A wake
  that names a `check` command (a terminal, or one message too large for a chat
  message) means run that command. Answer a `question` with
  `ORCA orchestration reply --id <message_id> --body "<answer>"` when the answer
  follows from the task or the user's instructions; otherwise ask the user first.
- An `escalation` with `stopReason` means the worker stopped without
  `worker_done`: for `lost`, inspect `worker-show` first — the original agent
  may still be running, and `unverifiable` liveness does not authorize sending
  mail or retrying (report the uncertainty instead); for `exited`, process exit
  is confirmed — stop if needed, then retry it or tell the user; for other stop
  reasons, steer it with `send`, stop and retry it, or tell the user.
- A `worker_done` settles its Task; never mark a reported failure completed.
- Report settled worker results and items needing user confirmation promptly
  in plain, concise terms (do not hold back an actionable update waiting for
  unrelated parallel workers unless the user asked for a single combined
  summary); summarize per Task when reporting multiple workers.
- Lost track? `ORCA orchestration inbox --terminal run:<run_id> --limit 50`
  shows mail `check` already handled.

Finished workers close on their own unless `worker-list` gives one a `next`; follow
it. Kept-open workers, including new-workspace ones, stay open for the user.
A closing worker also closes the setup terminal and startup tabs its start opened,
and terminals it created without `--keep-open` (workers started before this version,
or on a legacy paired host, have none); a failed setup stays open.
`send` reopens a closed worker when you need it again.
When starting an interactive worker in an existing workspace (`current` or
`path:<repoPath>`) where the user may inspect progress or jump in to chat
with the worker directly after it reports, pass `--keep-open` by default;
omit it only for throwaway background runs. To keep one already started, run
`ORCA orchestration worker-keep-open --dispatch <dispatch_id>`.

## Task spec

Keep each spec concise and faithful to the user's request and any context
the user asked to pass along: do not read source code, do speculative triage,
or pad the spec with guessed file paths, line numbers, or long checklists
unless the user asked you to analyze or design first (or your `SOUL.md`
explicitly requires a specific constraint, such as branch/worktree rules).
A failing command or check the worker runs is a result to report
(succeeded), not a failed Task, unless it keeps the worker from finishing.
A Task that succeeds unblocks its dependents even when its report lists
problems; if a later Task should start only on good results, start it
yourself after reading the report instead of making it depend on this one.
Follow the user's direction and your `SOUL.md` on whether to dispatch fixes
to a worker or handle them yourself.

When targeting a remote machine (`--on`) or when the user explicitly
directed placement to a specific machine via "Which machine", end a new
Task's spec with a second line (inside the quotes or as the last line of a
`--spec-file`); omit it for routine local dispatches:

```text
--spec "<task>
Placement: <machine name> (<kind> <id>), <reason>."
```

This machine is `this machine (local)`; a reason is `the user named it`.

Fetch this guide once. Summarize the worker's evidence clearly; rerun checks
only for a gap or contradiction.

## Safety

Silence, a timeout, or `unverifiable` liveness alone never proves exit or authorizes
autonomous recovery. For explicit user cancellation or assignment abandonment,
load `references/recovery-and-cleanup.md`: requesting a guarded stop or fencing an
assignment does not prove its agent stopped.

## References

`ORCA skills get orchestration --reference references/<file>.md`

| Situation                                                                 | Reference                            |
| ------------------------------------------------------------------------- | ------------------------------------ |
| Task DAGs, several Runs                                                   | `references/coordinator-loop.md`     |
| Another project or machine, child worktrees, SSH, WSL, a connected server | `references/placement-and-remote.md` |
| Group messages                                                            | `references/messaging-and-gates.md`  |
| A failed or unknown worker; retry, stop, reset                            | `references/recovery-and-cleanup.md` |
| How a worker ends: settled, ended, destroyed                              | `references/worker-teardown.md`      |
| Several independent workers at once                                       | `references/parallel-start.md`       |
| Custom argv or terminal layout                                            | `references/low-level-topology.md`   |
| Gemini desktop Task mode workers (`--agent gemini-task`, slot pool, FIFO) | `references/gemini-task.md`          |

## Group collaboration state

When working inside a Bot group turn, follow the current group consensus supplied with the turn, including which old agreements are retired. Do not infer consensus from other Bots’ prose. The owner maintains it through `orca bot group consensus list|add|update`; the detailed contract is `orca skills get orca-cli --reference bot-management`. Group turn IDs identify exact Bot sessions: `orca bot group turn --group <id> --operation <id> --json` returns `sessionId`, `viewId` and existing documents for that turn. After shell/python document writes, register each actual document with `orca bot group document add --group <id> --operation <id> --path <absolute-file> --json` before the final reply; do not register code, read-only files or another Bot’s files. Dedicated edits are derived from the operation’s journal. Use the group’s assigned manager Bot ID, never a display-name heuristic.

For cross-computer group members, require the `bots.group-remote-session.v1` capability for document and group-session actions. The host allocates a dedicated Bot session per pairing/group/topic, delivers ordinary peer mail to it, and binds each request to that session. Run `bot group turn --group <id> --operation <remote-request-id> --json` on the group host; preserve `hostId`, `environmentId`, pairing revision and workspace when opening results. Register shell-written documents on the receiving remote host using the request ID and that session’s injected identity. A legacy host can still receive mail, but its Home Chat is never a valid substitute for the unavailable independent group-session action.
