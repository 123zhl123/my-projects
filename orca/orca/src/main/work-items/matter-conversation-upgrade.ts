import type { CollectedMatter } from '../../shared/work-items/matter-collection-types'
import type { CollectedMessage } from './matter-collection-store'
import { completeStoredMatterSources } from './matter-extraction-commit'
import { confirmedMatterMessageKeys } from './matter-message-references'

export function planConversationAnalysisUpgrade(
  profile: string,
  sourceIds: string[],
  messages: CollectedMessage[],
  items: CollectedMatter[],
  expand: (messages: CollectedMessage[]) => CollectedMessage[]
) {
  const byIdentity = new Map(
    messages.map((message) => [
      JSON.stringify([message.conversationId, message.messageId]),
      message
    ])
  )
  const kinds = new Map(messages.map((message) => [message.conversationId, message.kind]))
  const completed = items
    .filter((item) => !item.deletedAt && !item.todo)
    .map((item) => {
      const thread = confirmedMatterMessageKeys(messages, item.sources)
      return completeStoredMatterSources(
        item,
        expand([
          ...messages.filter((message) => thread.has(message.key)),
          ...item.sources.map(
            (source) =>
              byIdentity.get(JSON.stringify([source.conversationId, source.messageId])) ?? {
                ...source,
                profile,
                kind: kinds.get(source.conversationId) ?? 'group'
              }
          )
        ])
      )
    })
    .filter((item) => item !== undefined)
  const protectedKeys = confirmedMatterMessageKeys(
    messages,
    items
      .filter((item) => item.status === 'confirmed' || item.deletedAt)
      .flatMap((item) => item.sources)
  )
  const active = new Set(sourceIds)
  return {
    completed,
    requeueKeys: messages
      .filter((message) => active.has(message.conversationId) && !protectedKeys.has(message.key))
      .map((message) => message.key)
  }
}
