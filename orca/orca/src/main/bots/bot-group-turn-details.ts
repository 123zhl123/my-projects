import { existingGroupDocuments, requireWrittenGroupDocument } from './bot-group-document-files'
import { registerRemoteGroupDocument } from './bot-group-remote-turn-details'
import { readRemoteGroupTurnFromGroup } from './bot-group-remote-turn-proxy'
import type {
  BotGroupTurnDocumentRegister,
  BotGroupTurnDetails
} from '../../shared/bots/bot-group-turn-document-registration'
import type { z } from 'zod'
import { botGroupTurnDocumentPaths } from '../../shared/bots/bot-group-turn-documents'
import { botGroupMemberViewId } from '../../shared/bots/bot-group-member-view'
import { botChatReads } from './bot-chat-reads'
import type { BotGroupRuntime } from './bot-group-runtime'

export async function readBotGroupTurnDetails(
  groups: BotGroupRuntime,
  input: z.infer<typeof BotGroupTurnDetails>
) {
  if (
    !groups.store.operationMessage(input.operationId) &&
    groups.store.remoteAskMessage(input.operationId)
  )
    return readRemoteGroupTurnFromGroup(groups, input.groupId, input.operationId)
  const group = groups.store.get(input.groupId)
  const message = groups.store.operationMessage(input.operationId)
  const turn = message?.turns.find((turn) => turn.operationId === input.operationId)
  if (!turn || !message || message.groupId !== group.id) {
    throw new Error('此轮回复不属于当前群。')
  }
  const bot = groups.runtime.bots.list().find((bot) => bot.id === turn.botId)
  const home = groups.runtime
    .listFolderWorkspaces()
    .find((folder) => folder.id === bot?.folderWorkspaceId)
  const items =
    turn.frozenItems ??
    (await botChatReads(groups.runtime).turnItems(turn.sessionId, [turn])).get(turn.operationId) ??
    []
  const documents = await existingGroupDocuments(
    [...botGroupTurnDocumentPaths(items), ...(turn.documents ?? [])],
    home?.folderPath
  )
  return {
    groupId: group.id,
    threadId: message.threadId,
    botId: turn.botId,
    operationId: turn.operationId,
    sessionId: turn.sessionId,
    viewId: botGroupMemberViewId({
      groupId: group.id,
      threadId: message.threadId,
      botId: turn.botId,
      botName: turn.botName,
      agent: turn.agent,
      sessionId: turn.sessionId
    }),
    documents
  }
}

export async function registerBotGroupTurnDocument(
  groups: BotGroupRuntime,
  input: z.infer<typeof BotGroupTurnDocumentRegister>
) {
  if (groups.store.directOperation(input.operationId)) {
    throw new Error('群内私聊回合不关联群聊公屏消息，无需登记群公屏文档。')
  }
  const message = groups.store.operationMessage(input.operationId)
  if (!message) return registerRemoteGroupDocument(groups.runtime, input)
  const turn = message.turns.find((turn) => turn.operationId === input.operationId)
  if (
    !message ||
    message.groupId !== input.groupId ||
    !turn ||
    turn.sessionId !== input.callerSessionId ||
    turn.revoked
  ) {
    throw new Error('只能登记当前 Bot 在当前群的本轮文档。')
  }
  const path = await requireWrittenGroupDocument(input.path, message.createdAt)
  const latest = groups.store.operationMessage(input.operationId)
  const current = latest?.turns.find((entry) => entry.operationId === input.operationId)
  if (!latest || !current || current.revoked) {
    throw new Error('此轮已失效。')
  }
  groups.store.update({
    ...latest,
    turns: latest.turns.map((entry) =>
      entry.operationId === input.operationId
        ? { ...entry, documents: [...new Set([...(entry.documents ?? []), path])] }
        : entry
    )
  })
  groups.changed(input.groupId)
  return { path, operationId: input.operationId, sessionId: turn.sessionId }
}
