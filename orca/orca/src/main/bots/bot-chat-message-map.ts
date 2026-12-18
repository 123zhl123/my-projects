import {
  formatOrcaSessionAddress,
  isOrcaSessionId
} from '../../shared/agent-session/identity/orca-session-address'
import type {
  AgentJournalRenderItem,
  AgentJournalSubmission
} from '../../shared/agent-session/journal/agent-session-journal-types'
import { structuredAgentSessionStatusPaneKey } from '../../shared/agent-session/view/structured-agent-session-tab'
import {
  buildBotChatMessageMap,
  type BotChatMessageMapPage
} from '../../shared/bots/bot-chat-message-map'
import { createCanonicalOrcaSessionResolver } from '../runtime/orchestration/addressing/session-lineage/canonical-orca-session-id'
import { readAgentSessionRecordStore } from '../runtime/orchestration/addressing/session-lineage/structured-session-lineage'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import {
  readChatDispatches,
  readChatOrchestrationMails,
  readSessionJournalWindow
} from './bot-chat-message-map-queries'

/** Reads the strictly session-isolated message map for a single Private Bot chat. */
export async function readBotChatMessageMap(
  runtime: OrcaRuntimeService,
  params: { botId: string; chatId: string }
): Promise<BotChatMessageMapPage> {
  const bot = runtime.bots.list().find((entry) => entry.id === params.botId)
  if (!bot) {
    throw new Error('bot_not_found')
  }

  await runtime.ensureStructuredAgentSessionHost().catch(() => undefined)
  const recordStore = readAgentSessionRecordStore()
  const canonicalRoot = recordStore
    ? createCanonicalOrcaSessionResolver(recordStore)
    : (id: string) => id
  const rootOf = (id: string): string => (isOrcaSessionId(id) ? canonicalRoot(id) : id)
  const chatRootId = rootOf(params.chatId)
  const homeRootId =
    bot.chatSessionId && isOrcaSessionId(bot.chatSessionId) ? rootOf(bot.chatSessionId) : null

  const lineageRecords = (recordStore?.listRecords() ?? []).filter(
    (record) => rootOf(record.sessionId) === chatRootId
  )
  const sessionIds = [
    ...new Set([params.chatId, chatRootId, ...lineageRecords.map((record) => record.sessionId)])
  ]
  const paneKeys = sessionIds.map((sessionId) => structuredAgentSessionStatusPaneKey(sessionId))
  const botHandles = [
    ...new Set(
      sessionIds.flatMap((sessionId) =>
        isOrcaSessionId(sessionId) ? [formatOrcaSessionAddress(sessionId), sessionId] : [sessionId]
      )
    )
  ]

  const primaryRecord =
    recordStore?.getRecord(params.chatId) ??
    recordStore?.getRecord(chatRootId) ??
    lineageRecords.at(-1)
  const chatTitle =
    chatRootId === homeRootId ? '主聊天' : primaryRecord?.conversationName?.trim() || '会话'

  const db = runtime.getOrchestrationDb()
  const { dispatches, dispatchIds, runIds, workerHandles } = await readChatDispatches(
    runtime,
    db,
    sessionIds,
    paneKeys
  )
  const messages = readChatOrchestrationMails(
    db,
    [...new Set([...botHandles, ...runIds.map((id) => `run:${id}`)])],
    workerHandles,
    dispatchIds
  )

  const journalItems: AgentJournalRenderItem[] = []
  const journalSubmissions: AgentJournalSubmission[] = []
  if (dispatches.length > 0) {
    const orderedSessions = lineageRecords.length
      ? [...lineageRecords].sort((a, b) => a.createdAt - b.createdAt).map((r) => r.sessionId)
      : [params.chatId]
    for (const sessionId of new Set(orderedSessions)) {
      const snap = await readSessionJournalWindow(sessionId)
      journalItems.push(...snap.items)
      journalSubmissions.push(...snap.submissions)
    }
  }

  return buildBotChatMessageMap({
    bot: {
      botId: bot.id,
      botName: bot.name,
      avatar: bot.avatar,
      avatarColor: bot.avatarColor,
      avatarOutfit: bot.avatarOutfit
    },
    chatId: params.chatId,
    chatTitle,
    botHandles,
    botPaneKeys: paneKeys,
    botRunIds: runIds,
    dispatches,
    messages,
    journal: { items: journalItems, submissions: journalSubmissions }
  })
}
