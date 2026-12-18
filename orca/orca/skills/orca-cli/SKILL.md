---
name: orca-cli
description: >-
  Manage Orca bots, their configuration, files and skills; operate worktrees, folder contexts, terminals, repos, automations, worktree
  comments, and orca's embedded browser through the `orca` CLI. Use when the user says
  "$orca-cli", "orca worktree", "child worktree", "spawn codex/claude in a worktree",
  "read/wait/send orca terminal", "handoff" / "handover" / "give this to another agent",
  "ask/tell/message another agent" (including an agent on a paired orca server), or
  "orca browser". Also use for opening, testing, screenshotting, or checking how a local or
  external web page renders while working in orca, unless the user or project names another
  browser tool; plain HTTP or API calls (curl, fetch) do not need it. Prefer it over raw git
  worktree, ad hoc PTYs, or Computer Use when orca state is involved. Use Computer Use only
  when a visible window needs GUI control that a CLI, filesystem, or API cannot do.
---

# orca CLI

This discovery stub loads the version-matched guide from the orca executable used for this session.

## Resolve the CLI for this session

Choose the executable once and reuse it for every later command:

- If the `ORCA_CLI_COMMAND` environment variable is set, use its value. Orca exports it
  in sessions it starts when it knows their executable, such as WSL terminals and agent
  chats.
- Otherwise, use `orca`.

The examples use `orca`. When `ORCA_CLI_COMMAND` names this session's
executable, substitute that path in the examples. Reuse it for later commands so
all operations reach the same client build.

If the selected executable cannot run, report its exact error and stop. Do not fall through
to another executable, which could silently target a different Orca build. Exception: on
Windows, when `ORCA_CLI_COMMAND` or `ORCA_TERMINAL_HANDLE` is set (Orca supplied the
executable), a sandboxed shell that reports it as not recognized or access denied before
Orca itself runs cannot read Orca's install. Re-run that command, and later Orca commands,
with escalated permissions before giving up.

## Load the version-matched guide before running orca commands

```text
orca skills get orca-cli
```

Prefer `--json`. Use the selected executable's `--help` for commands or flags the guide does
not cover. A `runtime_unavailable` error is usually transient while Orca is busy or
restarting: wait a few seconds and retry the command. Before retrying a command that changes
something, check whether it already took effect, and reuse any request ID the error names.
`ORCA open` can bring Orca's window to the front over the user's work, so never run it to
retry a failed command. Run it only when the user asks, or when Orca is really not running:
`ORCA status --json` reports `result.app.running: false`, or every command, `ORCA status`
included, still cannot connect after about 30 seconds of retries. If a command fails with
`runtime_access_denied`, your sandbox blocked the connection: re-run it with escalated
permissions, and do not run `ORCA open` or restart Orca. If `skills get` is unknown, explain
that updating Orca restores the guide; use `--help` for read-only discovery and do not guess
unsupported commands.
