import { useSyncExternalStore } from 'react'
import type { BotRef } from '@/lib/bot-hosts'
import type { Bot } from '../../../../../shared/bot-types'

export type GroupMessageMapRequest = {
  kind: 'group'
  group: BotRef
  threadId?: string
  title: string
  key: string
  openNonce: number
}

export type PrivateMessageMapRequest = {
  kind: 'private'
  bot: Bot
  chatId: string
  chatTitle: string
  title: string
  key: string
  openNonce: number
}

export type MessageMapRequest = GroupMessageMapRequest | PrivateMessageMapRequest

let request: MessageMapRequest | null = null
let openNonce = 0
const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function publish(next: MessageMapRequest | null): void {
  request = next
  for (const listener of listeners) {
    listener()
  }
}

export function groupMessageMapKey(hostId: string, groupId: string, threadId?: string): string {
  return `group:${hostId}:${groupId}:${threadId ?? ''}`
}

export function privateMessageMapKey(hostId: string, botId: string, chatId: string): string {
  return `private:${hostId}:${botId}:${chatId}`
}

export function openMessageMap(group: BotRef, threadId: string | undefined, title: string): void {
  openNonce += 1
  publish({
    kind: 'group',
    group,
    threadId,
    title,
    key: groupMessageMapKey(group.hostId, group.id, threadId),
    openNonce
  })
}

export function openPrivateMessageMap(bot: Bot, chatId: string, chatTitle: string): void {
  openNonce += 1
  publish({
    kind: 'private',
    bot,
    chatId,
    chatTitle,
    title: `${bot.name} · ${chatTitle}`,
    key: privateMessageMapKey(bot.hostId, bot.id, chatId),
    openNonce
  })
}

export const closeMessageMap = (): void => publish(null)
export const useMessageMapRequest = (): MessageMapRequest | null =>
  useSyncExternalStore(subscribe, () => request)
