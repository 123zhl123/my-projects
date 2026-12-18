import type { Bot } from '../../../../shared/bot-types'
import type { BotChatTreeChat, BotChatTreeWorker } from '../../../../shared/bots/bot-chat-tree'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import type {
  LightweightAgent,
  LightweightAgentChat
} from '../../../../shared/agent-session/lightweight-agents'
import {
  SESSION_HUB_STATUS_RANK,
  SESSION_HUB_WORKER_STATUS_RANK,
  classifyWorkerStatusTier,
  type SessionHubStatusTier
} from './session-hub-status'

export {
  SESSION_HUB_STATUS_RANK,
  SESSION_HUB_WORKER_STATUS_RANK,
  attributeBotNeedsYouItemsByChat,
  classifyAgentChatStatusTier,
  classifyBotChatStatusTier,
  classifyBotGroupRoomStatusTier,
  classifyWorkerStatusTier,
  type SessionHubAttributedBotNeedsYou,
  type SessionHubNeedsYouBucket,
  type SessionHubStatusTier
} from './session-hub-status'

export type SessionHubColumn = 'create' | 'sessions' | 'workers'

export type SessionHubEntityKind = 'bot' | 'agent' | 'group'

export const SESSION_HUB_KIND_RANK: Readonly<Record<SessionHubEntityKind, number>> = {
  bot: 0,
  agent: 1,
  group: 2
}

export type SessionHubCreateTarget =
  | {
      id: string
      kind: 'bot'
      bot: Bot
      label: string
      subtitle: string | null
      disabled: boolean
      offline: boolean
    }
  | {
      id: string
      kind: 'agent'
      agent: LightweightAgent
      label: string
      subtitle: string | null
      disabled: boolean
      unavailable: boolean
      checking: boolean
    }
  | {
      id: string
      kind: 'group'
      group: BotGroup
      label: string
      subtitle: string | null
      disabled: boolean
    }

export type SessionHubWorkerItem = {
  id: string
  bot: Bot
  chatId: string
  /** Owning live chat session id used to host the inline worker view inside the bot's top bar. */
  hostChatId: string | null
  chatTitle: string
  worker: BotChatTreeWorker
  title: string
  statusTier: SessionHubStatusTier
  sortAt: number
}

export type SessionHubExistingSession =
  | {
      id: string
      kind: 'bot'
      bot: Bot
      chat: BotChatTreeChat
      title: string
      ownerName: string
      statusTier: SessionHubStatusTier
      unread: boolean
      lastActiveAt: number
      current: boolean
      workers: readonly SessionHubWorkerItem[]
      workerTotal: number
      waitingWorkerCount: number
      runningWorkerCount: number
      preview: string | null
    }
  | {
      id: string
      kind: 'agent'
      chat: LightweightAgentChat
      title: string
      ownerName: string
      statusTier: SessionHubStatusTier
      unread: boolean
      lastActiveAt: number
      current: boolean
    }
  | {
      id: string
      kind: 'group'
      group: BotGroup
      roomId: string
      roomLabel: string
      title: string
      ownerName: string
      statusTier: SessionHubStatusTier
      groupStatus: 'permission' | 'working' | null
      unread: boolean
      lastActiveAt: number
      current: boolean
    }

export function sortSessionHubWorkers<
  T extends Pick<SessionHubWorkerItem, 'id' | 'title' | 'statusTier' | 'sortAt'>
>(workers: readonly T[]): T[] {
  return [...workers].sort(
    (a, b) =>
      SESSION_HUB_WORKER_STATUS_RANK[a.statusTier] - SESSION_HUB_WORKER_STATUS_RANK[b.statusTier] ||
      b.sortAt - a.sortAt ||
      a.title.localeCompare(b.title) ||
      a.id.localeCompare(b.id)
  )
}

export function resolveBotWorkerHostChatId(
  bot: Pick<Bot, 'chatSessionId'>,
  chat: Pick<BotChatTreeChat, 'chatId' | 'liveSessionId' | 'origin' | 'closed'>
): string | null {
  if (chat.closed) {
    return bot.chatSessionId?.trim() || null
  }
  if (chat.origin === 'home') {
    return chat.liveSessionId?.trim() || bot.chatSessionId?.trim() || chat.chatId.trim() || null
  }
  return chat.liveSessionId?.trim() || chat.chatId.trim() || bot.chatSessionId?.trim() || null
}

export function collectBotChatWorkers(
  bot: Bot,
  chat: BotChatTreeChat,
  chatTitle: string,
  extraFinished: readonly BotChatTreeWorker[] = []
): SessionHubWorkerItem[] {
  const byKey = new Map<string, BotChatTreeWorker>()
  // Prefer running records if a worker appears in both running and cached finished pages.
  for (const worker of extraFinished) {
    byKey.set(worker.key, worker)
  }
  for (const worker of chat.finished) {
    byKey.set(worker.key, worker)
  }
  for (const worker of chat.running) {
    byKey.set(worker.key, worker)
  }
  const hostChatId = resolveBotWorkerHostChatId(bot, chat)
  const items: SessionHubWorkerItem[] = [...byKey.values()].map((worker) => ({
    id: `${bot.hostId}:${bot.id}:${chat.chatId}:${worker.key}`,
    bot,
    chatId: chat.chatId,
    hostChatId,
    chatTitle,
    worker,
    title: worker.title || worker.branch || worker.key,
    statusTier: classifyWorkerStatusTier(worker),
    sortAt: worker.settledAt ?? worker.startedAt
  }))
  return sortSessionHubWorkers(items)
}

export function sortSessionHubExistingSessions<
  T extends Pick<SessionHubExistingSession, 'id' | 'kind' | 'title' | 'statusTier' | 'lastActiveAt'>
>(sessions: readonly T[]): T[] {
  return [...sessions].sort(
    (a, b) =>
      SESSION_HUB_STATUS_RANK[a.statusTier] - SESSION_HUB_STATUS_RANK[b.statusTier] ||
      SESSION_HUB_KIND_RANK[a.kind] - SESSION_HUB_KIND_RANK[b.kind] ||
      b.lastActiveAt - a.lastActiveAt ||
      a.title.localeCompare(b.title) ||
      a.id.localeCompare(b.id)
  )
}

export function orderSessionHubCreateTargets<T extends Pick<SessionHubCreateTarget, 'kind'>>(
  targets: readonly T[]
): T[] {
  return [...targets].sort((a, b) => SESSION_HUB_KIND_RANK[a.kind] - SESSION_HUB_KIND_RANK[b.kind])
}

function normalizeQuery(query: string): string {
  return query.trim().toLowerCase()
}

function matchesNeedle(needle: string, values: readonly (string | null | undefined)[]): boolean {
  if (!needle) {
    return true
  }
  return values.some((value) => Boolean(value && value.toLowerCase().includes(needle)))
}

export function filterSessionHubCreateTargets(
  targets: readonly SessionHubCreateTarget[],
  query: string
): SessionHubCreateTarget[] {
  const needle = normalizeQuery(query)
  if (!needle) {
    return [...targets]
  }
  return targets.filter((target) =>
    matchesNeedle(needle, [
      target.label,
      target.subtitle,
      target.kind === 'bot' ? 'bot' : target.kind === 'agent' ? 'agent' : 'group 群组'
    ])
  )
}

export function filterSessionHubExistingSessions(
  sessions: readonly SessionHubExistingSession[],
  query: string
): SessionHubExistingSession[] {
  const needle = normalizeQuery(query)
  if (!needle) {
    return [...sessions]
  }
  return sessions.filter((session) => {
    if (
      matchesNeedle(needle, [
        session.title,
        session.ownerName,
        session.kind === 'bot' ? session.preview : null,
        session.kind === 'bot' ? 'bot' : session.kind === 'agent' ? 'agent' : 'group 群组'
      ])
    ) {
      return true
    }
    if (session.kind === 'bot') {
      return session.workers.some((worker) =>
        matchesNeedle(needle, [
          worker.title,
          worker.worker.branch,
          worker.worker.agent,
          worker.worker.summary
        ])
      )
    }
    return false
  })
}
