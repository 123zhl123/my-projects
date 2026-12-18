import { BotAgentReadSchema } from '../../shared/bot-types'
import type { z } from 'zod'
import type {
  BotGroupRemoteTurnRead,
  BotGroupRemoteTurnDetails
} from '../../shared/bots/bot-group-remote-session'
import type { BotGroupTurnDocumentRegister } from '../../shared/bots/bot-group-turn-document-registration'
import { botGroupTurnDocumentPaths } from '../../shared/bots/bot-group-turn-documents'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { requireRemoteGroupRequest, remoteGroupStore } from './bot-group-remote-sessions'
import { requireStructuredHost } from './bot-chat-session'
import { botRequestsTurnAnswered } from './bot-turn-answered-requests'
import { existingGroupDocuments, requireWrittenGroupDocument } from './bot-group-document-files'

export async function readRemoteGroupTurn(
  runtime: OrcaRuntimeService,
  fingerprint: string,
  input: z.infer<typeof BotGroupRemoteTurnRead>
): Promise<BotGroupRemoteTurnDetails> {
  const request = requireRemoteGroupRequest(runtime, fingerprint, input)
  const bot = runtime.bots.list().find((bot) => bot.id === request.botId)
  const home = runtime.listFolderWorkspaces().find((folder) => folder.id === bot?.folderWorkspaceId)
  const host = await requireStructuredHost(runtime)
  const record = host.deps.store.getConversation(request.sessionId)
  if (
    !bot ||
    !home ||
    !record ||
    record.location.workspaceId !== `folder:${home.id}` ||
    request.sessionId === bot.chatSessionId
  ) {
    throw new Error('远端群内会话不可用；不会打开 Home Chat。')
  }
  const reads = await host.journalReads(request.sessionId)
  const snapshot = (
    await reads.operationWindow({ observedSince: request.createdAt, withoutTurnAhead: true })
  ).snapshot
  const owned = new Set<string>()
  let running = false
  for (const item of snapshot.items) {
    if (item.body.kind !== 'turn') {
      continue
    }
    const requests = await botRequestsTurnAnswered(
      reads,
      item.itemId,
      (id) => runtime.getOrchestrationDb().getBotRequest(id) !== undefined,
      { reportFallback: true }
    )
    if (requests.length > 0 && requests.every((id) => id === request.requestId)) {
      owned.add(item.itemId)
      running ||= item.body.state === 'running'
    }
  }
  const paths = botGroupTurnDocumentPaths(
    snapshot.items.filter(
      (item) => item.turnScope?.kind === 'turn' && owned.has(item.turnScope.turnItemId)
    )
  )
  return {
    sessionId: request.sessionId,
    groupId: request.groupId,
    threadId: request.threadId,
    requestId: request.requestId,
    botId: bot.id,
    botName: bot.name,
    agent: BotAgentReadSchema.parse(record.provider),
    folderWorkspaceId: home.id,
    folderPath: home.folderPath,
    documents: await existingGroupDocuments([...paths, ...request.documents], home.folderPath),
    documentsState: running || owned.size === 0 ? 'running' : 'ready'
  }
}

export async function registerRemoteGroupDocument(
  runtime: OrcaRuntimeService,
  input: z.infer<typeof BotGroupTurnDocumentRegister>
) {
  const store = remoteGroupStore(runtime)
  const request = store.request(input.operationId)
  if (
    !request ||
    request.groupId !== input.groupId ||
    request.sessionId !== input.callerSessionId
  ) {
    throw new Error('只能登记当前 Bot 在此远端群会话自己的本轮文档。')
  }
  requireRemoteGroupRequest(runtime, request.peerFingerprint, {
    conversationId: request.conversationId,
    requestId: request.requestId,
    botId: request.botId
  })
  const path = await requireWrittenGroupDocument(input.path, request.createdAt)
  const latest = store.request(request.requestId)!
  store.putRequest({ ...latest, documents: [...new Set([...latest.documents, path])] })
  return { path, operationId: request.requestId, sessionId: request.sessionId }
}
