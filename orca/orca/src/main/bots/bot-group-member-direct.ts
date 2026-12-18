// Mode A direct conversation inside a group member's own session: stays private to that member
// session without posting to the shared room, updating latest/unread, or triggering @ handoffs.
import type { z } from 'zod'
import { BotFailureError } from '../../shared/bots/bot-failure-copy'
import { botGroupConsensusContext } from '../../shared/bots/bot-group-consensus'
import type { BotGroup, BotGroupMessageImage } from '../../shared/bots/bot-group'
import type {
  BotGroupMemberSessionSend,
  BotGroupMemberSessionStop
} from '../../shared/bots/bot-group-member-session-params'
import type { Bot } from '../../shared/bot-types'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import { structuredAgentSessionPayloadFingerprint } from '../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import { structuredAgentSessionMessageSendMutation } from '../../shared/agent-session/requests/structured-agent-session-send-mutation'
import { mintAgentSessionOperationId } from '../runtime/orchestration/mailbox/structured-pointer/structured-pointer-operation-id'
import {
  getAgentSessionAttachmentClaimer,
  getAgentSessionAttachmentStore
} from '../native-chat/agent-session-attachments/agent-session-attachment-store-registry'
import { admitBotGroupMessageAttachments } from './bot-group-attachments'
import { botMessageBody, requireStructuredHost } from './bot-chat-session'
import type { SendBotGroupMessageOptions } from './bot-group-delivery'
import type { BotGroupRuntime } from './bot-group-runtime'

export type BotGroupMemberDirectTarget = {
  groupId: string
  threadId?: string
  botId: string
  sessionId: string
}

export type BotGroupMemberSessionSendResult = {
  ok: true
  operationId: string
  sessionId: string
  deduplicated?: true
}

/** Verifies the group/room exists, the member session is currently active in that room, and the
 *  bot is available and unpaused. */
export function assertDirectMemberActive(
  groups: BotGroupRuntime,
  target: BotGroupMemberDirectTarget
): { fullGroup: BotGroup; room: BotGroup; bot: Bot } {
  let fullGroup: BotGroup
  let room: BotGroup
  try {
    fullGroup = groups.store.get(target.groupId)
    room = groups.store.room(target.groupId, target.threadId)
  } catch {
    throw new BotFailureError('groupTurnInactive')
  }
  const active = room.members.some(
    (member) => member.botId === target.botId && member.sessionId === target.sessionId
  )
  if (!active) {
    throw new BotFailureError('groupTurnInactive')
  }
  const bot = groups.runtime.bots.list().find((entry) => entry.id === target.botId)
  if (!bot || bot.paused || !groups.runtime.bots.enabled()) {
    throw new BotFailureError('groupBotUnavailable')
  }
  return { fullGroup, room, bot }
}

export function buildBotGroupMemberDirectBody(input: {
  groupName: string
  topicLabel: string
  botName: string
  messageId: string
  text: string
  consensus?: BotGroup['consensus']
  images?: readonly BotGroupMessageImage[]
}) {
  const prompt = [
    botGroupConsensusContext(input.consensus),
    `[群内私聊 · 仅此会话可见] 这是用户在群聊 ${JSON.stringify(input.groupName)} / ${JSON.stringify(input.topicLabel)} 的「群内会话」中直接发送给 ${JSON.stringify(input.botName)} 的私聊消息。`,
    '你保留本话题的完整上下文、工具记录与思考，当前群共识仍有效。本轮消息与你的回复仅在此群内会话可见，不会发布到群聊公屏，也不会通过 @ 自动唤醒其他群成员。',
    '本轮没有群聊公屏消息 ID，请勿在本轮调用依赖群公屏 operationId 的 `bot group document add` 或群内成员协作请求。',
    `用户私聊消息（${input.messageId}）：\n${input.text || '（仅包含附件图片）'}`
  ].join('\n\n')
  return botMessageBody(prompt, { images: input.images })
}

export async function sendBotGroupMemberSessionMessage(
  groups: BotGroupRuntime,
  input: z.infer<typeof BotGroupMemberSessionSend>,
  options: SendBotGroupMessageOptions = {}
): Promise<BotGroupMemberSessionSendResult> {
  const prepared = await runKeyedSerializedOperation(groups.queues, input.groupId, async () => {
    const existing = groups.store.directOperationByMessageId(input.messageId)
    if (existing) {
      if (
        existing.groupId !== input.groupId ||
        existing.threadId !== input.threadId ||
        existing.botId !== input.botId ||
        existing.sessionId !== input.sessionId
      ) {
        throw new BotFailureError('groupMessageIdReused')
      }
      return { kind: 'deduplicated' as const, operationId: existing.operationId }
    }
    if (
      groups.store.directOperation(input.messageId) ||
      groups.store.operationMessage(input.messageId) ||
      groups.store.message(input.messageId)
    ) {
      throw new BotFailureError('groupMessageIdReused')
    }
    const { fullGroup, bot } = assertDirectMemberActive(groups, input)
    const host = await requireStructuredHost(groups.runtime)
    const requestedImages = input.images ?? []
    const images = await admitBotGroupMessageAttachments(
      {
        store: getAgentSessionAttachmentStore(),
        local: options.local === true,
        claim: getAgentSessionAttachmentClaimer(),
        memberSessionIds: [input.sessionId]
      },
      input.text,
      requestedImages
    )
    const operationId = mintAgentSessionOperationId(Date.now())
    groups.store.recordDirectOperation({
      operationId,
      messageId: input.messageId,
      groupId: fullGroup.id,
      threadId: input.threadId,
      botId: bot.id,
      sessionId: input.sessionId,
      createdAt: Date.now()
    })
    const topicLabel = input.threadId
      ? fullGroup.threads?.find((thread) => thread.id === input.threadId)?.title?.trim() || '话题'
      : '主聊天'
    const body = buildBotGroupMemberDirectBody({
      groupName: fullGroup.name,
      topicLabel,
      botName: bot.name,
      messageId: input.messageId,
      text: input.text,
      consensus: fullGroup.consensus,
      images
    })
    return { kind: 'deliver' as const, host, body, operationId }
  })

  if (prepared.kind === 'deduplicated') {
    return {
      ok: true,
      operationId: prepared.operationId,
      sessionId: input.sessionId,
      deduplicated: true
    }
  }

  const { host, body, operationId } = prepared
  const beforeRun = () => {
    assertDirectMemberActive(groups, input)
  }
  try {
    const message = structuredAgentSessionMessageSendMutation({
      sessionId: input.sessionId,
      clientOperationId: operationId,
      expectedRuntimeFence: host.deps.store.requireWritableRecord(input.sessionId).lease
        .runtimeFence,
      body,
      delivery: 'queue-if-active'
    })
    // Return as soon as the session admits or queues the message so the composer unlocks immediately
    // and Stop remains available while the Bot is working.
    const result = await host.send(
      { callerKey: `bot-group-direct:${input.threadId ?? input.groupId}:${input.botId}` },
      {
        ...message,
        beforeRun,
        personsMessage: true
      }
    )
    if (!result.ok) {
      throw new Error(result.refusal.message)
    }
    return { ok: true, operationId, sessionId: input.sessionId }
  } catch (error) {
    const admitted = await host
      .journalReads(input.sessionId)
      .then((reads) => reads.operationSent(operationId))
      .catch(() => false)
    if (!admitted) {
      groups.store.deleteDirectOperation(operationId)
    }
    throw error
  }
}

/** Cancels only this member's active turn without modifying any member's `stoppedThroughSequence`
 *  or affecting any other member in the group. */
export function stopBotGroupMemberSession(
  groups: BotGroupRuntime,
  input: z.infer<typeof BotGroupMemberSessionStop>
) {
  return runKeyedSerializedOperation(groups.queues, input.groupId, async () => {
    assertDirectMemberActive(groups, input)
    const host = await requireStructuredHost(groups.runtime)
    return host.cancel(
      { callerKey: `bot-group-member-stop:${input.groupId}:${input.botId}` },
      {
        envelope: {
          sessionId: input.sessionId,
          clientOperationId: mintAgentSessionOperationId(Date.now()),
          expectedRuntimeFence: host.deps.store.requireWritableRecord(input.sessionId).lease
            .runtimeFence,
          payloadFingerprint: structuredAgentSessionPayloadFingerprint({
            method: 'agentSession.cancel',
            sessionId: input.sessionId,
            fields: {}
          })
        }
      }
    )
  })
}
