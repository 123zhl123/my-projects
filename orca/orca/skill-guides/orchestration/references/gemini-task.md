# Gemini desktop Task workers (`--agent gemini-task`)

Use `--agent gemini-task` **only when the user explicitly requests the Gemini desktop client's Task mode**. Never auto-select it as a fallback for Codex, Claude, or Antigravity.

It drives the local signed macOS Gemini desktop app through Orca's native helper (`orca-gemini-task-macos`) and a per-slot spool directory. It consumes the user's Gemini Apps Task quota with no Gemini API key, `agy`, MCP bridge, or Orca PTY.

## Defaults and prerequisites

- **Default model/effort**: `--model carbon --effort high` (omitting them applies the same default). There is no hardcoded model whitelist: any non-empty `--model` is dynamically matched (case-insensitive exact/suffix/substring unique match) against Gemini desktop's live model menu (e.g. `carbon`, `neon`, `hydrogen`, or any future model label), and `--model current` keeps the Task's active model unchanged. If no unique choice matches, the adapter fails closed before sending and reports the live available choices. Because Gemini desktop exposes no independent High toggle, receipts record `effortVerified: false` and proceed normally.
- **Host scope**: local macOS host (`--environment local`) only; SSH/WSL workspaces and `--on` placement are refused.
- **Foreground recovery**: omit `--gemini-allow-foreground` for background-only operation; pass `--gemini-allow-foreground` when the user allows bringing Gemini forward (e.g. dedicated display) to close blocking sheets such as Usage Limits and switch to the target Task.

## Slot pool and automatic routing (recommended)

Inspect the configured pool and live busy/idle owners:

```text
ORCA orchestration gemini-slots --json
```

Slots are registered in `~/.orca/gemini-task-slots.json` under the three preset authorized roots (`~/my-projects`, `~/Desktop`, `~/`). When the registry exists, **do not pass the three legacy direct flags** (`--gemini-task-root`, `--gemini-task-title`, `--gemini-folder-name`); Orca routes automatically by narrowest matching root prefix and picks the first idle slot in that group:

```text
# Reuse current or existing workspace (auto-routes to narrowest matching root group)
ORCA orchestration worker-start --environment local \
  --agent gemini-task --model carbon --effort high \
  --worktree path:/abs/workspace --spec-file /abs/task.md \
  --gemini-allow-foreground --json

# Create a new git worktree first, then auto-route (worktrees under ~/orca/workspaces match the ~/ group)
ORCA orchestration worker-start --environment local \
  --agent gemini-task --model carbon --effort high \
  --worktree new-child --repo id:<repoId> --name <short-name> --setup skip \
  --spec-file /abs/task.md --gemini-allow-foreground --json

# Pin a specific slot id from gemini-slots
ORCA orchestration worker-start --environment local \
  --agent gemini-task --model carbon --effort high \
  --worktree path:/abs/workspace --gemini-slot dev2 \
  --spec-file /abs/task.md --gemini-allow-foreground --json

# Continue / follow up in the same Gemini Task session as an earlier Dispatch
ORCA orchestration worker-start --environment local \
  --agent gemini-task --model carbon --effort high \
  --worktree path:/abs/workspace --gemini-reuse-dispatch ctx_ID \
  --spec-file /abs/followup.md --gemini-allow-foreground --json
```

Routing rules:
- Automatic selection stays within the narrowest matching root group (never spills over to a broader root).
- `--worktree new-child` and `--worktree new-top-level` are supported; from a non-git folder (such as a Bot home), **never pass `--worktree current`** (`folder:...` fails with `repo_not_found`) — pass `--repo id:<repoId>` or `--worktree path:<existingPath>` (e.g. `path:$HOME` or a project checkout) instead.
- **macOS Gemini sandbox & native image-output limits**: even when a `home*` slot is connected to `~/`, Gemini desktop's local sandbox blocks reading or writing under `~/Library/...` (including Orca Bot home directories). Do not point a `gemini-task` worker at files under `~/Library/...`; inline needed prompt text in `--spec-file` or use a non-`~/Library` workspace path (e.g. `~/my-projects` or `~/Desktop`). Note also that Gemini desktop's built-in `image_gen` renders images inside the Gemini chat UI for preview/download and does not export raw image bytes directly to local disk.
- Direct bypass flags (`--gemini-task-root`, `--gemini-task-title`, `--gemini-folder-name`) remain supported only for ad-hoc/legacy Tasks outside `gemini-task-slots.json`.

## Global FIFO queue and concurrency

- **Slot queue**: if every eligible slot in the matched group is busy, the start returns `state: "starting"` with a Dispatch ID and queues FIFO (`gemini_waiting_slot`). Do not retry a queued start.
- **UI queue**: concurrent dispatches across Bots/processes serialize only the brief native UI send window through `~/.orca/gemini-task-ui-queue/queue.sqlite` plus an OS file lock (`gemini_waiting_ui`). Once submitted, the UI lock is released immediately so multiple Gemini Task slots run in parallel in the background.
- Inspect queue position and blocking slot/Dispatch with `worker-show`, `worker-read`, or `worker-list`.

## Reading, follow-ups, stop, and recovery

- **Completion**: Orca settles a job only when a matching `result.json` (version/ID/nonce) lands in the spool directory and delivers one atomic `worker_done` message. UI clicks alone never mark completion.
- **Follow-ups**: `orchestration send` to a settled `gemini-task` Dispatch does not auto-start a new Gemini turn; start a new Dispatch with `--gemini-reuse-dispatch <ctx_ID>`.
- **No PTY**: `--terminal`, `--keep-open`, and `worker-read --source terminal` are unsupported; use `worker-read --dispatch <id> --source auto --json`.
- **Stop**: `worker-stop` fails queued unsent jobs cleanly. For a submitted job, it fences Orca monitoring and attempts guarded AX cancel only when the open Task and latest instruction match; when physical subprocess termination cannot be proven, it returns `stop_unknown` and keeps the slot reservation until reconciled.
- **Retry**: retry only a proven unsent failure (`not_sent`) on the same Task with `--task <task_id> --retry-of <dispatch_id>` and the placement/Gemini flags. Never replace an uncertain or queued attempt.
