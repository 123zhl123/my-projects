import { botRefKey } from '@/lib/bot-hosts'
import type { AgentChatActivity } from '@/components/agents/agent-chat-activity'
import type { BotItemsRead } from '@/components/bots/items/use-bot-items'
import type { Bot } from '../../../../shared/bot-types'
import type { BotChatTreeChat, BotChatTreeWorker } from '../../../../shared/bots/bot-chat-tree'
import { isBotGroupMemberSession } from '../../../../shared/bots/bot-group'
import { botItemGroupOf, botItemStaleDays } from '../../../../shared/bots/bot-item-groups'
import { botItemActivityAt, type BotItem } from '../../../../shared/bots/bot-items'

/** Four-tier priority status shared across existing sessions and linked workers. */
export type SessionHubStatusTier = 'needs_decision' | 'done' | 'running' | 'other'

/** Existing-sessions column order: Needs decision -> Done (unread) -> Running -> Other. */
export const SESSION_HUB_STATUS_RANK: Readonly<Record<SessionHubStatusTier, number>> = {
  needs_decision: 0,
  done: 1,
  running: 2,
  other: 3
}

/** Linked-workers column order: Needs decision -> Running -> Done -> Other (failed/unreachable). */
export const SESSION_HUB_WORKER_STATUS_RANK: Readonly<Record<SessionHubStatusTier, number>> = {
  needs_decision: 0,
  running: 1,
  done: 2,
  other: 3
}

export type SessionHubNeedsYouBucket = {
  count: number
  latestAt: number
}

export type SessionHubAttributedBotNeedsYou = {
  /** Active `needs_you` items scoped to group member sessions (`bot-group-member-*`). */
  groupBySessionId: Map<string, SessionHubNeedsYouBucket>
  /** Active `needs_you` items scoped to specific private Bot chat ids. */
  privateByChatId: Map<string, SessionHubNeedsYouBucket>
  /** Non-group `needs_you` items whose source chat is Home or gone (fallback only for private Home Chat). */
  homeFallback: SessionHubNeedsYouBucket
}

function recordNeedsYouBucket(
  map: Map<string, SessionHubNeedsYouBucket>,
  key: string,
  activityAt: number
): void {
  const existing = map.get(key)
  if (existing) {
    existing.count += 1
    existing.latestAt = Math.max(existing.latestAt, activityAt)
  } else {
    map.set(key, { count: 1, latestAt: activityAt })
  }
}

/** Splits a bot's active `needs_you` items strictly by owning chat id so group-room items never leak into private Bot chats. */
export function attributeBotNeedsYouItemsByChat(
  bot: Pick<Bot, 'itemsStale'>,
  items: readonly BotItem[],
  now: number
): SessionHubAttributedBotNeedsYou {
  const staleDays = botItemStaleDays(bot.itemsStale)
  const groupBySessionId = new Map<string, SessionHubNeedsYouBucket>()
  const privateByChatId = new Map<string, SessionHubNeedsYouBucket>()
  const homeFallback: SessionHubNeedsYouBucket = { count: 0, latestAt: 0 }

  for (const item of items) {
    if (botItemGroupOf(item, staleDays, now) !== 'needs_you') {
      continue
    }
    const chatId = item.chat.id
    const activityAt = botItemActivityAt(item, now)
    if (isBotGroupMemberSession(chatId)) {
      recordNeedsYouBucket(groupBySessionId, chatId, activityAt)
      continue
    }
    if (chatId) {
      recordNeedsYouBucket(privateByChatId, chatId, activityAt)
    }
    if (item.chat.kind === 'home' || item.chat.gone) {
      homeFallback.count += 1
      homeFallback.latestAt = Math.max(homeFallback.latestAt, activityAt)
    }
  }

  return { groupBySessionId, privateByChatId, homeFallback }
}

export function collectSessionHubNeedsYouAttribution(
  orderedBots: readonly Bot[],
  itemsReadByBotKey: ReadonlyMap<string, BotItemsRead>,
  now: number
): {
  attributedByBotKey: Map<string, SessionHubAttributedBotNeedsYou>
  groupNeedsYouBySessionId: Map<string, SessionHubNeedsYouBucket>
} {
  const attributedByBotKey = new Map<string, SessionHubAttributedBotNeedsYou>()
  const groupNeedsYouBySessionId = new Map<string, SessionHubNeedsYouBucket>()

  for (const bot of orderedBots) {
    const botKey = botRefKey(bot)
    const itemsRead = itemsReadByBotKey.get(botKey)
    if (!itemsRead) {
      continue
    }
    const attributed = attributeBotNeedsYouItemsByChat(bot, itemsRead.items, now)
    attributedByBotKey.set(botKey, attributed)
    for (const [sessionId, bucket] of attributed.groupBySessionId) {
      const existing = groupNeedsYouBySessionId.get(sessionId)
      if (existing) {
        existing.count += bucket.count
        existing.latestAt = Math.max(existing.latestAt, bucket.latestAt)
      } else {
        groupNeedsYouBySessionId.set(sessionId, { ...bucket })
      }
    }
  }

  return { attributedByBotKey, groupNeedsYouBySessionId }
}

export function privateChatNeedsYouCount(
  chat: Pick<BotChatTreeChat, 'chatId' | 'liveSessionId' | 'origin' | 'closed'>,
  attributed: SessionHubAttributedBotNeedsYou | undefined,
  botHomeSessionId: string | null | undefined
): number {
  if (!attributed) {
    return 0
  }
  const directIds = new Set<string>()
  if (chat.chatId) {
    directIds.add(chat.chatId)
  }
  if (chat.liveSessionId) {
    directIds.add(chat.liveSessionId)
  }
  if (chat.origin === 'home' && !chat.closed && botHomeSessionId) {
    directIds.add(botHomeSessionId)
  }
  let directCount = 0
  for (const id of directIds) {
    directCount += attributed.privateByChatId.get(id)?.count ?? 0
  }
  if (chat.origin === 'home' && !chat.closed) {
    return Math.max(directCount, attributed.homeFallback.count)
  }
  return directCount
}

export function groupRoomNeedsYouSummary(
  roomSessionIds: ReadonlySet<string>,
  groupNeedsYouBySessionId: ReadonlyMap<string, SessionHubNeedsYouBucket>
): SessionHubNeedsYouBucket {
  let count = 0
  let latestAt = 0
  for (const sessionId of roomSessionIds) {
    const bucket = groupNeedsYouBySessionId.get(sessionId)
    if (bucket) {
      count += bucket.count
      latestAt = Math.max(latestAt, bucket.latestAt)
    }
  }
  return { count, latestAt }
}

export function classifyBotChatStatusTier(
  chat: Pick<BotChatTreeChat, 'live' | 'unread' | 'origin' | 'closed' | 'running' | 'runningTotal'>,
  chatNeedsYouItems = 0
): SessionHubStatusTier {
  const hasWaitingWorker = chat.running.some((worker) => worker.state === 'needs-you')
  if (chat.live === 'needs-you' || hasWaitingWorker || chatNeedsYouItems > 0) {
    return 'needs_decision'
  }
  if (chat.live === 'replying') {
    return 'running'
  }
  if (chat.unread) {
    return 'done'
  }
  const notRunning = chat.running.filter(
    (worker) => worker.state === 'needs-you' || worker.state === 'unreachable'
  ).length
  if (chat.runningTotal - notRunning > 0) {
    return 'running'
  }
  return 'other'
}

export function classifyAgentChatStatusTier(activity: AgentChatActivity): SessionHubStatusTier {
  switch (activity.status) {
    case 'attention':
      return 'needs_decision'
    case 'done':
      return 'done'
    case 'working':
      return 'running'
    case null:
      return 'other'
  }
}

export function classifyBotGroupRoomStatusTier(input: {
  groupStatus: 'permission' | 'working' | null
  unread: boolean
  memberLiveStates?: readonly BotChatTreeChat['live'][]
  memberRunningWorkers?: readonly Pick<BotChatTreeWorker, 'state'>[]
  groupNeedsYouItems?: number
}): SessionHubStatusTier {
  const memberLiveStates = input.memberLiveStates ?? []
  const memberRunningWorkers = input.memberRunningWorkers ?? []
  if (
    input.groupStatus === 'permission' ||
    memberLiveStates.includes('needs-you') ||
    memberRunningWorkers.some((worker) => worker.state === 'needs-you') ||
    (input.groupNeedsYouItems ?? 0) > 0
  ) {
    return 'needs_decision'
  }
  if (
    input.groupStatus === 'working' ||
    memberLiveStates.includes('replying') ||
    memberRunningWorkers.some(
      (worker) => worker.state === 'running' || worker.state === 'asking-bot'
    )
  ) {
    return 'running'
  }
  if (input.unread) {
    return 'done'
  }
  return 'other'
}

export function classifyWorkerStatusTier(
  worker: Pick<BotChatTreeWorker, 'state'>
): SessionHubStatusTier {
  switch (worker.state) {
    case 'needs-you':
      return 'needs_decision'
    case 'done':
      return 'done'
    case 'running':
    case 'asking-bot':
      return 'running'
    case 'failed':
    case 'unreachable':
      return 'other'
  }
}
