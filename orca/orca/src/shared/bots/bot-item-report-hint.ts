// The line a finished worker's report carries when the worker was started for an open item: the item
// as it is now, and the commands that update it.
import type { BotItem } from './bot-items'
import { botItemStatusName } from './bot-item-status-name'
import { slackThreadRefOfLink } from '../connectors/slack-mirror-state'

export type BotItemReportFact = Pick<BotItem, 'number' | 'title' | 'status' | 'doneMeans'> & {
  /** The thread, issue or pull request the item's work started in, where its result is owed. */
  startedIn?: string
}

const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** The command that posts in a Slack thread named by its link, which `slack post` reads only as a
 *  ref; null for any other place. */
export function slackThreadPostCommand(place: string, cli: string): string | null {
  const ref = slackThreadRefOfLink(place)
  return ref ? `${cli} slack post ${ref} "<文字>"` : null
}

// A chat that thread woke already answers it with its final message, and `slack post` refuses it.
function postedIn(place: string, cli: string): string {
  const command = slackThreadPostCommand(place, cli)
  return command ? `（${command}；工作台说明最终消息会发往该线程时，直接写最终消息）` : ''
}

export function formatBotItemReportHint(item: BotItemReportFact, cli = 'Orca'): string {
  const doneMeans = item.doneMeans ? oneLine(item.doneMeans) : ''
  const status = botItemStatusName(item.status, (_key, fallback) => fallback)
  return [
    `此 worker 为事项 ${item.number}“${oneLine(item.title)}”（${status}）启动。`,
    ...(doneMeans ? [`验收条件：${doneMeans}${/[.!?]$/.test(doneMeans) ? '' : '.'}`] : []),
    `结果影响事项时，用 ${cli} bot item <cancel|comment|done|set> ${item.number} 更新。`,
    ...(item.startedIn
      ? [
          `工作始于 ${item.startedIn}，请把此结果解决的内容发布到那里${postedIn(item.startedIn, cli)}。`
        ]
      : [])
  ].join(' ')
}
