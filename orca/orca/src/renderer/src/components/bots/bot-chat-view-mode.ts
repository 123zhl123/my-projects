import { useSyncExternalStore } from 'react'
import type { OrchestrationSessionWorkerState } from '../../../../shared/orchestration-session-workers'

/** Fallback worker metadata carried when jumping directly from an item or historical link,
 *  so finished, released, or older workers render immediately even outside the top-50 session list. */
export type BotChatWorkerSeed = {
  dispatchId: string
  title: string
  state: OrchestrationSessionWorkerState
  agent: string | null
  chatSessionId: string | null
  worktreeId: string | null
  host: 'local' | 'remote'
  summary: string | null
  reportBody?: string | null
  startedAt: number
  settledAt: number | null
}

export type BotChatViewMode =
  | { kind: 'chat' }
  | { kind: 'worker'; dispatchId: string; seed?: BotChatWorkerSeed }

const DEFAULT_CHAT_MODE: BotChatViewMode = { kind: 'chat' }

const chatModes = new Map<string, BotChatViewMode>()
const botRevisions = new Map<string, number>()
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function botScopeOfViewKey(key: string): string {
  const lastSeparator = key.lastIndexOf(':')
  return lastSeparator > 0 ? key.slice(0, lastSeparator) : key
}

function bumpBotRevision(key: string): void {
  const scope = botScopeOfViewKey(key)
  botRevisions.set(scope, (botRevisions.get(scope) ?? 0) + 1)
}

function sameViewMode(a: BotChatViewMode, b: BotChatViewMode): boolean {
  return (
    a.kind === b.kind &&
    (a.kind !== 'worker' ||
      (b.kind === 'worker' && a.dispatchId === b.dispatchId && a.seed === b.seed))
  )
}

export function botChatViewKey(hostId: string, botId: string, chatId: string): string {
  return `${hostId}:${botId}:${chatId}`
}

/** Monotonic counter bumped on every explicit view-mode write for this bot so async opens never clobber a newer user choice. */
export function getBotChatViewRevision(hostId: string, botId: string): number {
  return botRevisions.get(`${hostId}:${botId}`) ?? 0
}

export function setBotChatViewMode(key: string, mode: BotChatViewMode): void {
  const current = chatModes.get(key) ?? DEFAULT_CHAT_MODE
  if (sameViewMode(current, mode)) {
    return
  }
  if (mode.kind === 'chat') {
    chatModes.delete(key)
  } else {
    chatModes.set(key, mode)
  }
  bumpBotRevision(key)
  emit()
}

export function setBotChatViewModeForKeys(keys: readonly string[], mode: BotChatViewMode): void {
  let changed = false
  for (const key of keys) {
    const current = chatModes.get(key) ?? DEFAULT_CHAT_MODE
    if (sameViewMode(current, mode)) {
      continue
    }
    if (mode.kind === 'chat') {
      chatModes.delete(key)
    } else {
      chatModes.set(key, mode)
    }
    bumpBotRevision(key)
    changed = true
  }
  if (changed) {
    emit()
  }
}

export function getBotChatViewMode(key: string | null): BotChatViewMode {
  return key ? (chatModes.get(key) ?? DEFAULT_CHAT_MODE) : DEFAULT_CHAT_MODE
}

export function useBotChatViewMode(key: string | null): BotChatViewMode {
  return useSyncExternalStore(
    subscribe,
    () => getBotChatViewMode(key),
    () => DEFAULT_CHAT_MODE
  )
}
