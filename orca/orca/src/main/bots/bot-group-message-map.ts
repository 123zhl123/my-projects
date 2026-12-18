import * as z from 'zod'
import { BotGroupPeerScopeSchema } from '../../shared/bots/bot-group-schema'
import { botGroupCompletedReply } from '../../shared/bots/bot-group'
import type { BotGroupMessage, BotGroupTurn } from '../../shared/bots/bot-group'
import {
  messageMapRootIds,
  mergeMessageMapTransfers,
  type BotGroupMessageMapPage,
  type MessageMapActor,
  type MessageMapTransfer
} from '../../shared/bots/bot-group-message-map'
import { isQuietBotResult, quietBotResultText } from '../../shared/bot-quiet-result'
import { collectRemoteAnswers } from './bot-group-remote-answers'
import type { BotGroupRuntime } from './bot-group-runtime'
import { exposeUtcTimestamp } from '../runtime/orchestration/db/utc-timestamp'

const owner: MessageMapActor = { kind: 'owner', id: 'owner', name: '我' }
const RequestRecord = z.object({
  group: BotGroupPeerScopeSchema,
  fromBotId: z.string(),
  fromBotName: z.string(),
  toBotId: z.string(),
  toBotName: z.string(),
  fromWorker: z.boolean().optional()
})

function mailTime(value: string): number | null {
  const stamp = Date.parse(exposeUtcTimestamp(value) ?? '')
  return Number.isFinite(stamp) ? stamp : null
}

/** Reads only room posts and the peer mail explicitly bound to their root requests. */
export function readBotGroupMessageMap(
  groups: BotGroupRuntime,
  groupId: string,
  threadId?: string,
  beforeSequence?: number
): BotGroupMessageMapPage {
  const group = groups.store.room(groupId, threadId)
  const messages = collectRemoteAnswers(
    groups,
    groups.store.roomMessages(groupId, threadId, 40, beforeSequence)
  )
  const transfers: MessageMapTransfer[] = []
  const bots = groups.runtime.bots.list()
  const actor = (id: string, name: string, snapshot?: BotGroupTurn): MessageMapActor => {
    const bot = bots.find((entry) => entry.id === id)
    return {
      kind: 'bot',
      botId: id,
      botName: bot?.name ?? name,
      avatar: bot ? bot.avatar : (snapshot?.avatar ?? null),
      avatarColor: bot?.avatarColor ?? snapshot?.avatarColor,
      avatarOutfit: bot?.avatarOutfit ?? snapshot?.avatarOutfit
    }
  }
  const add = (message: BotGroupMessage, value: Omit<MessageMapTransfer, 'order'>) =>
    transfers.push({
      ...value,
      rootId: message.rootRequestId ?? message.id,
      order: value.at ?? message.createdAt
    })
  for (const message of messages) {
    if (message.author.kind === 'owner') {
      for (const turn of message.turns) {
        add(message, {
          id: `${message.id}:to:${turn.botId}`,
          from: owner,
          to: actor(turn.botId, turn.botName, turn),
          text: message.text || '图片消息',
          at: message.createdAt,
          kind: 'message'
        })
      }
    }
    if (message.mentioned && message.requester) {
      const recipient = message.turns[0]
      if (recipient) {
        const suffix = `:${recipient.botId}`
        const operationId =
          message.id.startsWith('handoff:') && message.id.endsWith(suffix)
            ? message.id.slice('handoff:'.length, -suffix.length)
            : ''
        const source = groups.store.operationMessage(operationId)
        const turn =
          source?.groupId === groupId && source.threadId === threadId
            ? source.turns.find((entry) => entry.operationId === operationId)
            : undefined
        const text = turn?.reply ?? botGroupCompletedReply(turn?.frozenItems ?? [])?.full
        add(message, {
          id: message.id,
          from: actor(message.requester.id, message.requester.name),
          to: actor(recipient.botId, recipient.botName, recipient),
          text: text ?? '',
          unavailable: !text,
          truncated: text !== undefined && text.length >= 16_000,
          at: message.createdAt,
          kind: 'handoff',
          after: [`${operationId}:reply`]
        })
      }
    }
    for (const turn of message.turns) {
      const frozen = turn.frozenItems ? botGroupCompletedReply(turn.frozenItems) : null
      const reply = turn.reply ?? frozen?.full
      const text = reply && isQuietBotResult(reply) ? quietBotResultText(reply) : reply
      // Explicit peer answers are mail below; a peer's private continuation is not an owner reply.
      if (
        text?.trim() &&
        (!message.requester || message.mentioned) &&
        !message.answeredBy &&
        !turn.answer &&
        !message.fromItems &&
        !message.fromReports
      ) {
        add(message, {
          id: `${turn.operationId}:reply`,
          from: actor(turn.botId, turn.botName, turn),
          to: owner,
          text,
          at: turn.replyAt ?? frozen?.completedAt ?? null,
          kind: 'reply',
          after: [message.mentioned ? message.id : `${message.id}:to:${turn.botId}`],
          truncated: !frozen && text.length >= 16_000
        })
      }
    }
    for (const ask of message.remoteAsks ?? []) {
      const remote: MessageMapActor = {
        kind: 'bot',
        botId: ask.botId,
        botName: ask.name,
        avatar: ask.avatar,
        avatarColor: ask.avatarColor,
        avatarOutfit: ask.avatarOutfit,
        environmentId: ask.environmentId
      }
      if (message.author.kind === 'owner') {
        add(message, {
          id: ask.requestId,
          from: owner,
          to: remote,
          text: message.text || '图片消息',
          at: message.createdAt,
          kind: 'message'
        })
      }
      if (ask.reply?.kind === 'answer') {
        add(message, {
          id: `${ask.requestId}:reply`,
          from: remote,
          to: owner,
          text: ask.reply.text,
          at: null,
          kind: 'reply',
          after: [ask.requestId],
          truncated: ask.reply.truncated
        })
      }
    }
  }
  const roots = messageMapRootIds(messages)
  const db = groups.runtime.getOrchestrationDb()
  if (roots.length) {
    const rows = db.db
      .prepare(
        `SELECT r.message_id, r.record FROM bot_requests r
       JOIN bot_group_messages g ON g.id = json_extract(r.record, '$.group.rootRequestId')
       WHERE g.group_id = ? AND coalesce(json_extract(g.record, '$.threadId'), '') = ?
       AND json_extract(r.record, '$.group.id') = ?
       AND g.id IN (${roots.map(() => '?').join(',')}) ORDER BY r.rowid`
      )
      .all(groupId, threadId ?? '', groupId, ...roots)
    for (const row of rows) {
      let record: z.infer<typeof RequestRecord>
      try {
        const parsed = RequestRecord.safeParse(JSON.parse(String(row.record)))
        if (!parsed.success || parsed.data.fromWorker) {
          continue
        }
        record = parsed.data
      } catch {
        continue
      }
      const mail = db.getMessageById(String(row.message_id))
      if (!mail) {
        continue
      }
      const from = actor(record.fromBotId, record.fromBotName)
      const to = actor(record.toBotId, record.toBotName)
      const at = mailTime(mail.created_at)
      const root = groups.store.message(record.group.rootRequestId)
      const order = Math.max(at ?? 0, (root?.createdAt ?? 0) + 1)
      transfers.push({
        id: mail.id,
        from,
        to,
        text: mail.body,
        at,
        order,
        sequence: mail.sequence,
        rootId: record.group.rootRequestId,
        after: root?.turns.map((turn) => `${root.id}:to:${turn.botId}`),
        kind: 'request'
      })
      for (const answer of db.db
        .prepare(
          'SELECT id, body, created_at, sequence FROM messages WHERE thread_id = ? AND from_handle = ? AND to_handle = ? ORDER BY sequence'
        )
        .all(mail.id, mail.to_handle, mail.from_handle)) {
        const answerAt = mailTime(String(answer.created_at))
        transfers.push({
          id: String(answer.id),
          from: to,
          to: from,
          text: String(answer.body),
          at: answerAt,
          order: Math.max(answerAt ?? 0, order),
          sequence: Number(answer.sequence),
          rootId: record.group.rootRequestId,
          after: [mail.id],
          kind: 'reply'
        })
      }
    }
  }
  const first = messages[0]?.sequence ?? null
  return {
    group,
    transfers: mergeMessageMapTransfers([], transfers),
    beforeSequence: first,
    hasEarlier: first !== null && groups.store.roomMessages(groupId, threadId, 1, first).length > 0
  }
}
