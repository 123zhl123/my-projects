#!/usr/bin/env bash
set -euo pipefail

# Lightweight source-linked CLI shim: runs the repo's compiled out/cli/index.js
# using the installed CodexWorkbench.app runtime without restarting or re-signing the app.
SCRIPT_DIR="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd)"
REPO_ROOT="$(cd -P "$SCRIPT_DIR/.." >/dev/null 2>&1 && pwd)"
APP_PATH="${CODEX_WORKBENCH_APP_PATH:-$HOME/Applications/CodexWorkbench.app}"
CLI="$REPO_ROOT/orca/out/cli/index.js"

if [ ! -f "$CLI" ]; then
  echo "未找到源码编译后的 CLI 入口：$CLI" >&2
  echo "请先运行：npm run update:cli" >&2
  exit 1
fi

export ORCA_NODE_OPTIONS="${NODE_OPTIONS-}"
export ORCA_NODE_REPL_EXTERNAL_MODULE="${NODE_REPL_EXTERNAL_MODULE-}"
unset NODE_OPTIONS
unset NODE_REPL_EXTERNAL_MODULE

ELECTRON="$APP_PATH/Contents/MacOS/CodexWorkbench"
NODE="$APP_PATH/Contents/Helpers/Orca Agents.app/Contents/MacOS/Orca Agents"

case "${1-}" in
  open|serve|profile|-*)
    if [ "$#" -ne 1 ] || [[ $1 != --version && $1 != -v && $1 != --help ]]; then
      if [ -x "$ELECTRON" ]; then
        ELECTRON_RUN_AS_NODE=1 exec "$ELECTRON" "$CLI" "$@"
      fi
    fi
    ;;
esac

if [ -x "$NODE" ]; then
  if [ -x "$ELECTRON" ]; then
    export ORCA_CLI_ELECTRON_EXECUTABLE="$ELECTRON"
  fi
  unset ELECTRON_RUN_AS_NODE
  exec "$NODE" "$CLI" "$@"
fi

if [ -x "$ELECTRON" ]; then
  ELECTRON_RUN_AS_NODE=1 exec "$ELECTRON" "$CLI" "$@"
fi

exec node "$CLI" "$@"
