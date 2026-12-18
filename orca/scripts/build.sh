#!/bin/zsh
set -euo pipefail
TASK_ROOT=${0:A:h:h}
exec node "$TASK_ROOT/scripts/workbench.mjs" build "$@"
