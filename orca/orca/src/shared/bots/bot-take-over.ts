// The owner hands a workspace to a bot (Hand to bot…): what Orca tells the bot, and what its chat shows.
import * as z from 'zod'
import { TOOK_OVER_GOAL_HEADING, TOOK_OVER_TURN_PREFIX } from '../native-chat/took-over-notice'

export const BOT_TAKE_OVER_GOAL_MAX = 4_000

const Name = z.string().trim().min(1).max(200)

export const BotTakeOverSchema = z.object({
  workspace: z.object({
    id: z.string().min(1),
    name: Name,
    project: Name.optional(),
    /** The paired computer it runs on, by the name the owner sees; absent on this computer. */
    computer: Name.optional(),
    /** Its environment id, for `--environment` on a paired computer. */
    environment: z.string().min(1).optional()
  }),
  /** Its agents, as the sidebar card names them ("Codex"); they keep running and work for the bot. */
  agents: z.array(Name).max(50),
  /** What the owner wants done with it, in their words; absent, the bot asks. */
  goal: z.string().trim().min(1).max(BOT_TAKE_OVER_GOAL_MAX).optional()
})

export type BotTakeOver = z.infer<typeof BotTakeOverSchema>

/** The bot's one-line answer when no goal came with the workspace. */
export function botTakeOverAskLine(takeOver: Pick<BotTakeOver, 'workspace' | 'agents'>): string {
  const count = takeOver.agents.length
  const agents = count === 0 ? '' : `（${count} 个智能体）`
  return `我已接管 ${takeOver.workspace.name}${agents}。接下来需要做什么？`
}

/** Orca's turn to the bot: the hand-over as context, then what to do now. The chat draws it as a
 *  divider (and the goal as the owner's words), never as this text. */
export function botTakeOverKickoff(takeOver: BotTakeOver): string {
  const { workspace, agents, goal } = takeOver
  const where = [
    `id:${workspace.id}`,
    ...(workspace.project ? [`项目 ${workspace.project}`] : []),
    ...(workspace.environment
      ? [
          `在配对电脑${workspace.computer ? ` ${workspace.computer}` : ''}上（环境 ${workspace.environment}）`
        ]
      : [])
  ].join(', ')
  const team =
    agents.length === 0
      ? '其中没有打开的智能体。'
      : `其中的智能体继续运行，现由你负责：${agents.join(', ')}。\`orca worktree ps --json\` 可查看各自地址。`
  const lines = [
    `${TOOK_OVER_TURN_PREFIX}${workspace.name}（${where}）。工作台已将其移到你的主目录下，不要再次移动。${team}]`
  ]
  if (!goal) {
    lines.push(
      `用户尚未给出目标，不执行命令，不联系其中智能体。只精确回复以下一行，然后等待：“${botTakeOverAskLine(takeOver)}”`
    )
    return lines.join('\n\n')
  }
  lines.push(
    agents.length === 0
      ? '没有智能体可询问，阅读其 PR 和提交以了解进展。'
      : '按 `orca skills get orca-cli --reference bots` 中“接管工作区”的第 2 步，逐个询问智能体当前进展。',
    '随后用几句话告知用户当前进展，并开始处理用户请求。',
    `${TOOK_OVER_GOAL_HEADING}${goal}`
  )
  return lines.join('\n\n')
}
