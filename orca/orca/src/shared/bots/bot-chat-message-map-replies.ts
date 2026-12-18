import type { MessageMapActor, MessageMapTransfer } from './bot-group-message-map'
import type { BotChatMessageMapDispatch, BotChatMessageMapMail } from './bot-chat-message-map'
import {
  parseJsonObject,
  readStringField,
  type ExtractedChatTurn
} from './bot-chat-message-map-turns'

export type DispatchMailPair = {
  mail: BotChatMessageMapMail
  dispatch: BotChatMessageMapDispatch
}

export function classifyChatOrchestrationMails(args: {
  dispatches: readonly BotChatMessageMapDispatch[]
  messages: readonly BotChatMessageMapMail[]
  botHandles: readonly string[]
  botPaneKeys: readonly string[]
  botRunIds: readonly string[]
}): {
  botToWorkerMails: DispatchMailPair[]
  workerToBotMails: DispatchMailPair[]
  workerToBotById: Map<string, BotChatMessageMapDispatch>
} {
  const { dispatches, messages, botHandles, botPaneKeys, botRunIds } = args
  const dispatchById = new Map(dispatches.map((dispatch) => [dispatch.dispatchId, dispatch]))
  const botHandleSet = new Set<string>([...botHandles, ...botRunIds.map((runId) => `run:${runId}`)])
  const botPaneKeySet = new Set<string>(botPaneKeys)

  const handleToDispatches = new Map<string, BotChatMessageMapDispatch[]>()
  for (const dispatch of dispatches) {
    for (const handle of new Set([`dispatch:${dispatch.dispatchId}`, ...dispatch.workerHandles])) {
      if (handle) {
        handleToDispatches.set(handle, [...(handleToDispatches.get(handle) ?? []), dispatch])
      }
    }
  }

  const resolveDispatch = (
    handle: string,
    payload: string | null,
    questionDispatchId: string | null | undefined,
    createdAt: number | null
  ): BotChatMessageMapDispatch | null => {
    if (questionDispatchId && dispatchById.has(questionDispatchId)) {
      return dispatchById.get(questionDispatchId)!
    }
    const parsed = parseJsonObject(payload)
    const payloadDispatchId = readStringField(parsed, ['dispatchId', 'dispatch_id', 'senderDispatchId'])
    if (payloadDispatchId && dispatchById.has(payloadDispatchId)) {
      return dispatchById.get(payloadDispatchId)!
    }
    const payloadTaskId = readStringField(parsed, ['taskId', 'task_id'])
    if (payloadTaskId) {
      const byTask = dispatches.find((dispatch) => dispatch.taskId === payloadTaskId)
      if (byTask) {
        return byTask
      }
    }
    if (handle.startsWith('dispatch:')) {
      const direct = dispatchById.get(handle.slice('dispatch:'.length))
      if (direct) {
        return direct
      }
    }
    const candidates = handleToDispatches.get(handle)
    if (!candidates?.length) {
      return null
    }
    if (candidates.length === 1 || createdAt === null) {
      return candidates.at(-1)!
    }
    return candidates.findLast((d) => d.createdAt <= createdAt + 2_000) ?? candidates[0]!
  }

  const orderedMessages = [...messages]
    .filter((mail) => mail.type !== 'heartbeat')
    .sort((a, b) => a.sequence - b.sequence || (a.createdAt ?? 0) - (b.createdAt ?? 0))

  const botToWorkerMails: DispatchMailPair[] = []
  const workerToBotMails: DispatchMailPair[] = []
  const workerToBotById = new Map<string, BotChatMessageMapDispatch>()

  for (const mail of orderedMessages) {
    const fromIsBot =
      botHandleSet.has(mail.fromHandle) ||
      (mail.senderPaneKey !== null && botPaneKeySet.has(mail.senderPaneKey))
    const toIsBot = botHandleSet.has(mail.toHandle)
    if (fromIsBot && !toIsBot && mail.type !== 'dispatch') {
      const target = resolveDispatch(mail.toHandle, mail.payload, mail.questionDispatchId, mail.createdAt)
      if (target) {
        botToWorkerMails.push({ mail, dispatch: target })
      }
    } else if (toIsBot && !fromIsBot) {
      const source = resolveDispatch(mail.fromHandle, mail.payload, mail.questionDispatchId, mail.createdAt)
      if (source) {
        workerToBotMails.push({ mail, dispatch: source })
        workerToBotById.set(mail.id, source)
      }
    }
  }

  return { botToWorkerMails, workerToBotMails, workerToBotById }
}

export function collectBotReportTransfers(args: {
  turns: readonly ExtractedChatTurn[]
  botActor: MessageMapActor
  ownerActor: MessageMapActor
  emittedWorkerTransferByMailId: ReadonlyMap<string, MessageMapTransfer>
  emittedWorkerTransfers: readonly MessageMapTransfer[]
}): MessageMapTransfer[] {
  const { turns, botActor, ownerActor, emittedWorkerTransferByMailId, emittedWorkerTransfers } = args
  const reports: MessageMapTransfer[] = []
  const claimedWorkerTransferIds = new Set<string>()

  const pushReports = (turn: ExtractedChatTurn, matched: readonly MessageMapTransfer[], replyText: string) => {
    const byRoot = new Map<string, MessageMapTransfer[]>()
    for (const entry of matched) {
      claimedWorkerTransferIds.add(entry.id)
      const rootId = entry.rootId ?? entry.id
      byRoot.set(rootId, [...(byRoot.get(rootId) ?? []), entry])
    }
    const replyAt = turn.assistantAt ?? turn.completedAt ?? turn.startedAt
    for (const [rootId, group] of byRoot) {
      const maxParentOrder = Math.max(...group.map((entry) => entry.order))
      const suffix = byRoot.size > 1 ? `:${rootId}` : ''
      reports.push({
        id: `report:${turn.key}${suffix}`,
        rootId,
        from: botActor,
        to: ownerActor,
        text: replyText,
        at: replyAt,
        order: Math.max(replyAt ?? maxParentOrder, maxParentOrder + 1),
        after: group.map((entry) => entry.id),
        kind: 'reply',
        badge: group.length > 1 ? '汇总汇报' : '结果汇报',
        ...(group.length === 1 && group[0]?.dispatchId ? { dispatchId: group[0].dispatchId } : {})
      })
    }
  }

  for (const turn of turns) {
    const replyText = turn.assistantTexts.join('\n\n').trim()
    if (!replyText) {
      continue
    }
    const matched = turn.mailNoticeMessageIds
      .map((messageId) => emittedWorkerTransferByMailId.get(messageId))
      .filter((entry): entry is MessageMapTransfer => entry !== undefined)
    if (matched.length > 0) {
      pushReports(turn, matched, replyText)
    }
  }

  const unclaimed = emittedWorkerTransfers.filter((entry) => !claimedWorkerTransferIds.has(entry.id))
  if (unclaimed.length === 0) {
    return reports
  }

  for (let i = 0; i < turns.length; i += 1) {
    const turn = turns[i]!
    if (turn.humanInputs.length > 0 || turn.mailNoticeMessageIds.length > 0 || turn.startedAt === null) {
      continue
    }
    const replyText = turn.assistantTexts.join('\n\n').trim()
    if (!replyText) {
      continue
    }
    const prevEnd = turns[i - 1]?.completedAt ?? turns[i - 1]?.startedAt ?? 0
    const matched = unclaimed.filter(
      (entry) =>
        !claimedWorkerTransferIds.has(entry.id) &&
        entry.at !== null &&
        entry.at >= prevEnd - 2_000 &&
        entry.at <= turn.startedAt! + 2_000
    )
    if (matched.length > 0) {
      pushReports(turn, matched, replyText)
    }
  }

  return reports
}
