import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const runner = resolve(root, 'scripts/workbench.mjs')
const steps = [
  ['源码完整性', 'python3', ['-B', 'scripts/verify_orca.py']],
  ['后端类型', process.execPath, [runner, 'run', 'tc:node']],
  ['前端类型', process.execPath, [runner, 'run', 'tc:web']],
  ['CLI 类型', process.execPath, [runner, 'run', 'tc:cli']],
  ['产物网络与账号刷新', process.execPath, [runner, 'exec', 'vitest', 'run', '--config', 'config/vitest.config.ts',
    'src/main/artifacts/artifact-cloud-transport.test.ts', 'src/main/orca-profiles/cloud-session/profile-cloud-session-refresh.test.ts', '--maxWorkers=2']],
  ['群聊持久化与交接', process.execPath, [runner, 'exec', 'vitest', 'run', '--config', 'config/vitest.config.ts',
    'src/shared/agent-session/view/structured-agent-session-config-warnings.test.ts',
    'src/main/bots/bot-group-message-map.test.ts',
    'src/shared/bots/message-map-rounds.test.ts',
    'src/main/cfuse/cfuse-resume-handle.test.ts', 'src/main/bots/bot-home.test.ts', 'src/shared/bot-memory-line-kinds.test.ts', 'src/main/bots/bot-memory-chinese-compatibility.test.ts', 'src/main/bots/chinese-prompt-contracts.test.ts', 'src/main/bots/bot-group-follow-up-mail.test.ts', 'src/main/bots/bot-group-mail-root.test.ts',
    'src/main/skills/bundled-skill-install/workbench-cli-skill-namespace.test.ts', 'src/main/skills/bundled-skill-install/bundled-skill-plan-execution.test.ts', 'src/shared/workbench/branding.test.ts', 'src/main/bots/bot-group-rollback-fields.test.ts', 'src/main/bots/bot-group-store-path-mask.test.ts', 'src/cli/bots/bot-management.test.ts', 'src/main/runtime/rpc/methods/bots-caller-gates.test.ts', 'src/main/bots/bot-group-topic-members.test.ts', 'src/shared/bots/bot-group-member-view.test.ts', '--maxWorkers=2']]
]
for (const [name, program, args] of steps) {
  const result = spawnSync(program, args, { cwd: root, encoding: 'utf8', env: process.env, maxBuffer: 16 * 1024 * 1024 })
  if (result.error || result.status !== 0) {
    process.stderr.write(`${name}失败\n${result.stdout ?? ''}${result.stderr ?? ''}${result.error ?? ''}\n`)
    process.exit(result.status ?? 1)
  }
  process.stdout.write(`${name}通过\n`)
}
