import { redactEphemeralVmRecipeDiagnosticText } from '../../remote-runtime/ephemeral-vm-recipes/ephemeral-vm-recipe-diagnostic-redaction'

export type EnvironmentSetupFailureContext = {
  /** The step that failed, in the words the user saw (for example "Provision VM"). */
  step: string
  error: string
  log?: string
}

const MAX_LOG_LINES = 40
const MAX_LOG_CHARS = 4_000
const MAX_ERROR_CHARS = 500
// Recipe ids are orca.yaml keys; anything else would break the inline code span.
const SAFE_RECIPE_ID = /^[A-Za-z0-9._-]{1,128}$/
// Unquoted secrets common in provisioning output; the shared redactor covers URLs and JSON fields.
const BEARER_TOKEN = /\b(authorization\s*:\s*(?:bearer|token|basic)\s+)\S+/gi
const SECRET_ASSIGNMENT =
  /\b([A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|API_KEY|ACCESS_KEY)[A-Z0-9_]*\s*[=:]\s*)("[^"]*"|'[^']*'|\S+)/gi

/** The agent loads the guide through the CLI, so the skill does not have to be installed first. */
export function buildEnvironmentSetupAgentPrompt(args: {
  recipeId?: string
  failure?: EnvironmentSetupFailureContext
}): string {
  const recipeDoctor =
    args.recipeId && SAFE_RECIPE_ID.test(args.recipeId)
      ? `\`orca vm recipe doctor ${args.recipeId} --json\``
      : '`orca vm recipe doctor <recipe-id> --json`'
  const lines = [
    '使用 orca-per-workspace-env 技能，让此仓库在独立工作区环境运行。未安装时用 `orca skills get orca-per-workspace-env` 加载。',
    '',
    '目标：编写或修复 orca.yaml 中的 `environmentRecipes`、`scripts.setup` 及其调用的脚本。',
    `- 运行 ${recipeDoctor}，修复所有失败检查。`,
    '- 在环境内运行 `orca vm env doctor --run-setup --json`，修复缺少 CLI、智能体登录、Git 访问、初始化脚本和磁盘空间等失败项。',
    '- 每次修复后重新运行两项诊断，直到没有失败；逐项解决或说明所有警告。',
    '- 遵循技能说明：付费或需交互的步骤先询问，绝不将秘密写入文件或提交。',
    '- 遵循用户及仓库对分支的约定。结束时提交改动并创建说明变化的 PR，除非用户另有要求。'
  ]
  if (args.failure) {
    lines.push('', `上次尝试在“${oneLine(args.failure.step)}”失败：${oneLine(args.failure.error)}`)
    const tail = logTail(args.failure.log)
    if (tail) {
      lines.push('上次输出：', '```', tail, '```')
    }
  }
  return lines.join('\n')
}

function logTail(log: string | undefined): string {
  if (!log?.trim()) {
    return ''
  }
  // Redact before cutting: a cut inside a URL would hide its scheme from the redactor.
  const tail = redact(log.trimEnd()).split(/\r?\n/).slice(-MAX_LOG_LINES).join('\n')
  return tail.length > MAX_LOG_CHARS ? tail.slice(-MAX_LOG_CHARS) : tail
}

/** Inline text stays one bounded, redacted line so it cannot pose as prompt structure. */
function oneLine(text: string): string {
  const flat = redact(text).replace(/\s+/g, ' ').trim()
  return flat.length > MAX_ERROR_CHARS ? `${flat.slice(0, MAX_ERROR_CHARS)}…` : flat
}

function redact(text: string): string {
  // A fence inside the log would close ours and let log text read as instructions.
  return redactEphemeralVmRecipeDiagnosticText(text)
    .replace(BEARER_TOKEN, '$1[redacted]')
    .replace(SECRET_ASSIGNMENT, '$1[redacted]')
    .replace(/```/g, "'''")
}
