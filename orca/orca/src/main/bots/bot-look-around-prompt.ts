// What a look-around run is asked: find what waits on the owner and suggest next steps, reading only.
import { BOT_QUIET_MARKER } from '../../shared/bot-quiet-result'
import { SUGGESTION_LIMITS } from '../../shared/bots/bot-look-around'
import { BOT_ORCA_CLI } from './bot-preamble'
import type { lookHistory } from './bot-look-around-state'

const DEFAULT_FOCUS = '查找等待用户处理的事项，包括评审请求、失败检查、待回答问题及已承诺的跟进。'

function titles(heading: string, list: readonly string[]): string[] {
  return list.length === 0 ? [] : [heading, ...list.map((title) => `- ${title}`)]
}

/** How every look's prompt opens; older looks are known by it. */
export const LOOK_AROUND_PROMPT_OPENING = '只读巡查：查找等待用户处理的事项'

export function lookAroundPrompt(input: {
  focus: string
  history: ReturnType<typeof lookHistory>
}): string {
  const cli = BOT_ORCA_CLI
  return [
    `${LOOK_AROUND_PROMPT_OPENING}，最多为建议列表提出 ${SUGGESTION_LIMITS.perRun} 项后续步骤。`,
    '',
    '本轮只读：可以读取文件、运行只读命令（`gh pr view|list|checks|diff`、`gh issue|run view|list`、`git log|show|diff|status|rev-parse|ls-files`，' +
      `\`${cli} bot connectors|list|chats\`、\`${cli} bot item list|show\`、\`${cli} bot work list\`、\`${cli} slack find|read|check\`、\`${cli} linear issue|search|list-issues\`、\`${cli} automations list|show\`、\`${cli} repo list\`、\`${cli} worktree ps\`），并提出建议。` +
      '可用 `;`、`&&` 或 `||` 连接只读命令，也可在末尾使用 `2>&1`。管道、`$(...)` 和其他重定向会被拒绝；不支持的操作不要重试，改为提出建议。不要编辑 MEMORY.md 或其他文件。',
    '',
    `巡查重点：${input.focus.trim() || DEFAULT_FOCUS}`,
    '',
    `另查 \`${cli} worktree ps --since 7d\`，寻找职责和重点相关、有活动智能体且尚未归属 Bot 的工作区。根据最近活动判断并归类；只有能说明具体下一步及用户可减少的跟进负担时才建议接管。通过 \`${cli} bot list\` 查其他 Bot 的职责，需要时推荐合适的 Bot。使用 \`bot suggest\` 提交建议，ask 中应注明接管的 Bot 与工作区 ID。`,
    '',
    ...titles('仍在列表中：只有仍然成立时才能使用同一标题再次建议：', input.history.open),
    '',
    ...titles('用户最近开始了这些建议，可以据此判断偏好：', input.history.started),
    '',
    ...titles('用户已忽略这些建议，不得换个说法再次提出：', input.history.dismissed),
    '',
    `每项建议执行 \`${cli} bot suggest --title '...' --why '...' --ask '...' [--link <url>]\`：`,
    `- title：具体要做什么，少于 ${SUGGESTION_LIMITS.title} 字符。`,
    '- why：用一句话说明为什么现在需要做。',
    '- ask：以用户口吻写出发给你的执行请求。',
    '- link：相关线程、Issue 或 PR 链接。',
    '各值必须单行并用英文单引号包裹，内部不得含单引号、双引号、弯引号、`&`、`|`、`<`、`>`、`^`、`%`、`!`；值中的 `,`、`;` 后必须有空格。其他引用形式会被拒绝。只提出下一步明确的建议；没有值得做的事就不提。',
    '',
    `完成后以 ${BOT_QUIET_MARKER} 结束；标记之前可给用户一行简短说明。`
  ]
    .filter((line, index, lines) => line !== '' || lines[index - 1] !== '')
    .join('\n')
}
