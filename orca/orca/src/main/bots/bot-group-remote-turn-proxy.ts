import { BotGroupRemoteTurnDetails } from '../../shared/bots/bot-group-remote-session'
import type { BotGroupRuntime } from './bot-group-runtime'

export async function readRemoteGroupTurnFromGroup(
  groups: BotGroupRuntime,
  groupId: string,
  requestId: string
) {
  const message = groups.store.remoteAskMessage(requestId)
  const ask = message?.remoteAsks?.find((ask) => ask.requestId === requestId)
  if (!message || message.groupId !== groupId || !ask) {
    throw new Error('远端请求不属于此群。')
  }
  if (!ask.remoteSession) {
    throw new Error('此远端请求未建立独立群内会话，请升级远端后发起新一轮消息。')
  }
  const server = await groups.runtime.resolveOrchestrationWorkerServer(ask.environmentId)
  if (server.pairingRevision !== ask.remoteSession.pairingRevision) {
    throw new Error('远端配对已更换，不能将旧请求转到新主机。')
  }
  const details = BotGroupRemoteTurnDetails.parse(
    await groups.runtime.callOrchestrationWorkerServer(
      ask.environmentId,
      'bots.groups.readRemoteTurn',
      { conversationId: ask.remoteSession.conversationId, requestId, botId: ask.botId },
      15_000,
      undefined,
      { expectedEnvironmentPairingRevision: ask.remoteSession.pairingRevision }
    )
  )
  if (
    details.sessionId !== ask.remoteSession.sessionId ||
    details.requestId !== requestId ||
    details.groupId !== groupId ||
    details.threadId !== message.threadId ||
    details.botId !== ask.botId
  ) {
    throw new Error('远端返回的主机、群或轮次归属不匹配。')
  }
  return {
    ...details,
    documents: details.documents.map((file) => ({
      ...file,
      hostId: `runtime:${ask.environmentId}` as const
    })),
    operationId: requestId,
    viewId: details.sessionId,
    hostId: `runtime:${ask.environmentId}` as const,
    environmentId: ask.environmentId,
    computer: ask.computer,
    pairingRevision: ask.remoteSession.pairingRevision
  }
}
