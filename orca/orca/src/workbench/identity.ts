import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

import { WORKBENCH_NAME, WORKBENCH_CLI } from '../shared/workbench/branding'
export { WORKBENCH_NAME, WORKBENCH_CLI, workbenchPrompt } from '../shared/workbench/branding'

export function workbenchDataDirectory(): string {
  if (process.env.CODEX_WORKBENCH_DATA_DIR) {return process.env.CODEX_WORKBENCH_DATA_DIR}
  if (process.env.VITEST) {return join(tmpdir(), 'codex-workbench-tests', String(process.pid))}
  const base =
    process.platform === 'darwin'
      ? join(homedir(), 'Library', 'Application Support')
      : process.platform === 'win32'
        ? (process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'))
        : (process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'))
  return join(base, 'CodexExpressionClient')
}

export function workbenchProjectDirectory(): string {
  return process.env.CODEX_WORKBENCH_PROJECT ?? join(homedir(), 'my-projects')
}

export function workbenchContext(): string {
  const project = workbenchProjectDirectory()
  const knowledge =
    process.env.CODEX_WORKBENCH_KNOWLEDGE_ROOT ?? join(project, '.Ai-Delivery-Knowledge')
  return `你运行在 ${WORKBENCH_NAME} 中。使用简体中文，先给结论再说明依据。\n项目工作目录：${project}\n项目知识库：${knowledge}\n工作台 CLI：${WORKBENCH_CLI}\n开发前读取目标仓库的 AGENTS.md。在现有分支上工作，保留用户已有改动。部署与新建迭代按知识库中的对应指南执行。`
}
