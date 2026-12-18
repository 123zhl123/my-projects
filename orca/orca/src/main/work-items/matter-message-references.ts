import type { MatterEvidence } from '../../shared/work-items/matter-collection-types'
import type { CollectedMessage } from './matter-collection-store'
import { dwsRecord, normalizeMatterMessage } from './matter-collection-dws'

export function quotedMatterMessage(message: CollectedMessage): CollectedMessage | undefined {
  const marker = '\n引用消息：'
  const start = message.excerpt.indexOf(marker)
  if (start === -1) {
    return undefined
  }
  try {
    const quote = dwsRecord(JSON.parse(message.excerpt.slice(start + marker.length)))
    if (
      !quote.openMessageId ||
      (quote.openConversationId && quote.openConversationId !== message.conversationId)
    ) {
      return undefined
    }
    return normalizeMatterMessage(
      quote,
      {
        id: message.conversationId,
        name: message.conversationName,
        kind: message.kind,
        scheduled: true,
        realtime: false
      },
      message.profile
    )
  } catch {
    return undefined
  }
}

export function matterQuotedId(message: CollectedMessage): string | undefined {
  return message.quotedMessageId ?? quotedMatterMessage(message)?.messageId
}

export function expandMatterReferences(
  seeds: CollectedMessage[],
  lookup: (message: CollectedMessage, id: string) => CollectedMessage | undefined
): CollectedMessage[] {
  const found = new Map(seeds.map((message) => [message.key, message]))
  const queue = [...seeds]
  for (let index = 0; index < queue.length; index++) {
    if (queue.length > 1000) {
      throw new Error('事项引用链过长，原始消息已保留')
    }
    const message = queue[index]
    const id = matterQuotedId(message)
    if (!id) {
      continue
    }
    const parent = lookup(message, id) ?? quotedMatterMessage(message)
    if (
      parent &&
      parent.profile === message.profile &&
      parent.conversationId === message.conversationId &&
      !found.has(parent.key)
    ) {
      found.set(parent.key, parent)
      queue.push(parent)
    }
  }
  return [...found.values()].sort((a, b) => a.sentAt - b.sentAt || a.key.localeCompare(b.key))
}

export function confirmedMatterMessageKeys(
  messages: CollectedMessage[],
  sources: MatterEvidence[]
): Set<string> {
  const protectedKeys = new Set(sources.map((source) => source.key))
  const identities = new Map(
    [...sources, ...messages].map((message) => [
      JSON.stringify([message.conversationId, message.messageId]),
      message.key
    ])
  )
  const links = messages.flatMap((message) => {
    const id = matterQuotedId(message)
    const parent = id ? identities.get(JSON.stringify([message.conversationId, id])) : undefined
    return parent ? [[message.key, parent]] : []
  })
  for (;;) {
    const before = protectedKeys.size
    for (const [child, parent] of links) {
      if (protectedKeys.has(child) || protectedKeys.has(parent)) {
        protectedKeys.add(child)
        protectedKeys.add(parent)
      }
    }
    if (before === protectedKeys.size) {
      return protectedKeys
    }
  }
}
