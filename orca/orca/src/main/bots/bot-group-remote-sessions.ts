import { parseOrcaSessionAddress } from '../../shared/agent-session/identity/orca-session-address'
import type { AgentJournalMessageItem } from '../../shared/agent-session/journal/agent-session-journal-types'
import { createHash } from 'node:crypto'
import type { z } from 'zod'
import type {
  BotGroupRemoteSessionPrepare,
  BotGroupRemoteTurnRead
} from '../../shared/bots/bot-group-remote-session'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import {
  BotGroupRemoteSessionStore,
  type RemoteGroupRequest
} from './bot-group-remote-session-store'
import { requireStructuredHost, startBotSession } from './bot-chat-session'

const queues = new Map<string, Promise<void>>()
export const isRemoteGroupSession = (sessionId: string): boolean =>
  sessionId.startsWith('bot-remote-group-')
const stores = new WeakMap<object, BotGroupRemoteSessionStore>()
export function remoteGroupStore(runtime: OrcaRuntimeService): BotGroupRemoteSessionStore {
  const db = runtime.getOrchestrationDb().db
  let store = stores.get(db)
  if (!store) {
    store = new BotGroupRemoteSessionStore(db)
    stores.set(db, store)
  }
  return store
}

export async function prepareRemoteGroupSession(
  runtime: OrcaRuntimeService,
  peerFingerprint: string,
  input: z.infer<typeof BotGroupRemoteSessionPrepare>
) {
  const db = runtime.getOrchestrationDb()
  db.assertPeerMailConversation(input.conversationId, peerFingerprint)
  const bot = runtime.bots.list().find((bot) => bot.id === input.botId)
  if (!bot || bot.paused) {
    throw new Error('远端群成员 Bot 不存在或已暂停。')
  }
  const sessionId = `bot-remote-group-${createHash('sha256')
    .update(
      JSON.stringify([
        peerFingerprint,
        input.conversationId,
        input.groupId,
        input.threadId ?? '',
        bot.id,
        bot.agent
      ])
    )
    .digest('hex')
    .slice(0, 40)}`
  return runKeyedSerializedOperation(queues, sessionId, async () => {
    const store = remoteGroupStore(runtime)
    const previous = store.request(input.requestId)
    if (
      previous &&
      (previous.sessionId !== sessionId || previous.peerFingerprint !== peerFingerprint)
    ) {
      throw new Error('远端群请求 ID 已属于其他会话。')
    }
    const host = await requireStructuredHost(runtime)
    const saved = store.session(sessionId)
    if (saved && !host.deps.store.getConversation(sessionId)) {
      throw new Error('此远端群会话已删除，不能替换为 Home Chat。')
    }
    if (!saved) {
      await startBotSession(runtime, bot, { sessionId, background: true })
      store.putSession({
        sessionId,
        peerFingerprint,
        conversationId: input.conversationId,
        groupId: input.groupId,
        threadId: input.threadId,
        botId: bot.id
      })
      await host.setUserConversationName(sessionId, `${input.groupName} · 群内会话`, 'rename')
    }
    if (!previous) {
      store.putRequest({
        ...store.session(sessionId)!,
        requestId: input.requestId,
        createdAt: Date.now(),
        documents: []
      })
    }
    return { sessionId }
  })
}

export function requireRemoteGroupRequest(
  runtime: OrcaRuntimeService,
  peerFingerprint: string,
  input: z.infer<typeof BotGroupRemoteTurnRead>
): RemoteGroupRequest {
  const db = runtime.getOrchestrationDb()
  db.assertPeerMailConversation(input.conversationId, peerFingerprint)
  const request = remoteGroupStore(runtime).request(input.requestId)
  const mail = db.getPeerMailMessage(input.requestId)
  const message = db.getMessageById(input.requestId)
  if (
    !request ||
    request.peerFingerprint !== peerFingerprint ||
    request.conversationId !== input.conversationId ||
    request.botId !== input.botId ||
    mail?.conversation_id !== input.conversationId ||
    !db.getBotRequest(input.requestId) ||
    parseOrcaSessionAddress(message?.to_handle ?? '') !== request.sessionId
  ) {
    throw new Error('找不到此配对主机实际投递的群请求。')
  }
  return request
}

export function remoteGroupMailBody(
  runtime: OrcaRuntimeService,
  input: { sessionId: string; body: AgentJournalMessageItem }
) {
  if (!isRemoteGroupSession(input.sessionId)) {
    return input.body
  }
  const notice = input.body.from?.orchestration
  if (notice?.message !== 'mail-notice') {
    return input.body
  }
  const store = remoteGroupStore(runtime)
  const requests = notice.messages.flatMap(({ messageId }) => {
    const request = store.request(messageId)
    return request?.sessionId === input.sessionId ? [request] : []
  })
  return {
    ...input.body,
    blocks: [
      {
        type: 'text' as const,
        text: `这是独立的远端群内会话，不是 Home Chat。只处理以下本轮请求。使用 shell/python 生成或修改文档后，在最终回复前登记实际文件（不登记代码、只读、前轮或其他 Bot 文件）：\n${requests.map((request) => `groupId=${request.groupId}, operationId=${request.requestId}; 使用 "\${ORCA_CLI_COMMAND:-Orca}" bot group document add --group ${request.groupId} --operation ${request.requestId} --path <绝对路径>`).join('\n')}`
      },
      ...input.body.blocks
    ]
  }
}
