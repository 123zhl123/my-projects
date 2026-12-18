import {
  mergeMessageMapTransfers,
  type MessageMapActor,
  type MessageMapTransfer
} from './bot-group-message-map'
import type {
  BotChatMessageMapDispatch,
  BotChatMessageMapPage,
  BuildBotChatMessageMapInput
} from './bot-chat-message-map-types'
export type {
  BotChatMessageMapBot,
  BotChatMessageMapDispatch,
  BotChatMessageMapJournal,
  BotChatMessageMapMail,
  BotChatMessageMapPage,
  BuildBotChatMessageMapInput
} from './bot-chat-message-map-types'
import {
  extractChatJournalTurns,
  findTurnAtTimestamp,
  formatMailText,
  formatTaskResultText,
  resolveWorkerRootIds,
  workerMailBadgeAndKind,
  type ExtractedChatTurn
} from './bot-chat-message-map-turns'
import {
  classifyChatOrchestrationMails,
  collectBotReportTransfers,
  type DispatchMailPair
} from './bot-chat-message-map-replies'

const OWNER_ACTOR: MessageMapActor = { kind: 'owner', id: 'owner', name: '我' }

/**
 * Builds a strictly session-isolated message map for a single Private Bot chat.
 * Includes only: (1) 我 → Bot triggering a worker dispatch/follow-up, (2) Bot → Worker,
 * (3) Worker → Bot, and (4) Bot → 我 reporting worker results. Excludes chitchat and direct worker chats.
 */
export function buildBotChatMessageMap(input: BuildBotChatMessageMapInput): BotChatMessageMapPage {
  const botActor: MessageMapActor = {
    kind: 'bot',
    botId: input.bot.botId,
    botName: input.bot.botName,
    avatar: input.bot.avatar,
    avatarColor: input.bot.avatarColor,
    avatarOutfit: input.bot.avatarOutfit
  }
  const dispatches = [...input.dispatches].sort(
    (a, b) => a.createdAt - b.createdAt || a.dispatchId.localeCompare(b.dispatchId)
  )
  if (dispatches.length === 0) {
    return {
      botId: input.bot.botId,
      botName: input.bot.botName,
      chatId: input.chatId,
      chatTitle: input.chatTitle,
      transfers: []
    }
  }

  const dispatchById = new Map(dispatches.map((d) => [d.dispatchId, d]))
  const workerRootByDispatch = resolveWorkerRootIds(dispatches)
  const latestDispatchByRoot = new Map<string, string>()
  for (const d of dispatches) {
    latestDispatchByRoot.set(workerRootByDispatch.get(d.dispatchId) ?? d.dispatchId, d.dispatchId)
  }
  const workerActorOf = (d: BotChatMessageMapDispatch): MessageMapActor => {
    const rootId = workerRootByDispatch.get(d.dispatchId) ?? d.dispatchId
    return {
      kind: 'worker',
      workerId: rootId,
      dispatchId: latestDispatchByRoot.get(rootId) ?? d.dispatchId,
      workerName: d.title || d.taskId,
      agent: d.agent
    }
  }

  const { botToWorkerMails, workerToBotMails, workerToBotById } = classifyChatOrchestrationMails({
    dispatches,
    messages: input.messages,
    botHandles: input.botHandles,
    botPaneKeys: input.botPaneKeys,
    botRunIds: input.botRunIds
  })

  const turns = extractChatJournalTurns(input.journal)
  const triggerTurnByDispatch = new Map<string, ExtractedChatTurn>()
  for (const turn of turns) {
    for (const id of turn.agentStartDispatchIds) {
      if (dispatchById.has(id) && !triggerTurnByDispatch.has(id)) {
        triggerTurnByDispatch.set(id, turn)
      }
    }
  }
  for (const d of dispatches) {
    if (!triggerTurnByDispatch.has(d.dispatchId)) {
      const matched = findTurnAtTimestamp(turns, d.dispatchedAt ?? d.createdAt)
      if (matched) {
        triggerTurnByDispatch.set(d.dispatchId, matched)
      }
    }
  }
  const triggerTurnByBotMail = new Map<string, ExtractedChatTurn>()
  for (const { mail } of botToWorkerMails) {
    const matched = findTurnAtTimestamp(turns, mail.createdAt)
    if (matched) {
      triggerTurnByBotMail.set(mail.id, matched)
    }
  }

  const triggeringHumanTurnKeys = new Set<string>(
    [...triggerTurnByDispatch.values(), ...triggerTurnByBotMail.values()]
      .filter((t) => t.humanInputs.length > 0)
      .map((t) => t.key)
  )

  const transfers: MessageMapTransfer[] = []
  const ownerIdByTurnKey = new Map<string, string>()
  const ownerOrderById = new Map<string, number>()

  for (const turn of turns) {
    if (!triggeringHumanTurnKeys.has(turn.key) || turn.humanInputs.length === 0) {
      continue
    }
    const first = turn.humanInputs[0]!
    const id = `owner:${first.itemId}`
    ownerIdByTurnKey.set(turn.key, id)
    ownerOrderById.set(id, first.at)
    transfers.push({
      id,
      rootId: id,
      from: OWNER_ACTOR,
      to: botActor,
      text: turn.humanInputs.map((entry) => entry.text).join('\n\n'),
      at: first.at,
      order: first.at,
      kind: 'message',
      badge: '触发指令'
    })
  }

  const outboundByDispatch = new Map<string, { id: string; rootId: string; at: number }[]>()
  const dispatchRootById = new Map<string, string>()
  const hasWorkerReturn = new Set(workerToBotMails.map((entry) => entry.dispatch.dispatchId))

  for (const d of dispatches) {
    const turn = triggerTurnByDispatch.get(d.dispatchId)
    const ownerId = turn ? ownerIdByTurnKey.get(turn.key) : undefined
    const transferId = `dispatch:${d.dispatchId}`
    const at = d.dispatchedAt ?? d.createdAt
    const rootId = ownerId ?? transferId
    const badge = d.followUpOfDispatchId ? '追加指令' : d.retryOfDispatchId ? '重试派发' : '派发任务'
    const isActive =
      !hasWorkerReturn.has(d.dispatchId) && (d.liveState === 'running' || d.liveState === 'waiting')
    transfers.push({
      id: transferId,
      rootId,
      from: botActor,
      to: workerActorOf(d),
      text: d.spec.trim() || d.title || d.taskId,
      subject: d.title || undefined,
      at,
      order: ownerId ? Math.max(at, (ownerOrderById.get(ownerId) ?? 0) + 1) : at,
      ...(ownerId ? { after: [ownerId] } : {}),
      kind: 'dispatch',
      dispatchId: d.dispatchId,
      badge,
      ...(isActive ? { status: d.liveState } : {})
    })
    dispatchRootById.set(d.dispatchId, rootId)
    outboundByDispatch.set(d.dispatchId, [{ id: transferId, rootId, at }])
  }

  const deferredReplies: DispatchMailPair[] = []
  for (const entry of botToWorkerMails) {
    const { mail, dispatch } = entry
    const turn = triggerTurnByBotMail.get(mail.id)
    const ownerId = turn ? ownerIdByTurnKey.get(turn.key) : undefined
    const isReply = Boolean(mail.threadId && workerToBotById.has(mail.threadId))
    if (isReply && !ownerId) {
      deferredReplies.push(entry)
      continue
    }
    const prior = outboundByDispatch.get(dispatch.dispatchId)?.at(-1)
    const transferId = `mail:${mail.id}`
    const at = mail.createdAt ?? dispatch.createdAt
    const parentId = ownerId ?? prior?.id
    const rootId = ownerId ?? prior?.rootId ?? transferId
    transfers.push({
      id: transferId,
      rootId,
      from: botActor,
      to: workerActorOf(dispatch),
      text: formatMailText(mail.subject, mail.body),
      subject: mail.subject.trim() || undefined,
      at: mail.createdAt,
      order: Math.max(at, (prior?.at ?? 0) + 1),
      sequence: mail.sequence,
      ...(parentId ? { after: [parentId] } : {}),
      kind: 'request',
      dispatchId: dispatch.dispatchId,
      badge: isReply ? '回复提问' : '追加指令'
    })
    outboundByDispatch.set(dispatch.dispatchId, [
      ...(outboundByDispatch.get(dispatch.dispatchId) ?? []),
      { id: transferId, rootId, at }
    ])
  }

  const emittedWorkerByMailId = new Map<string, MessageMapTransfer>()
  const emittedWorkerTransfers: MessageMapTransfer[] = []
  const hasWorkerDone = new Set<string>()

  for (const { mail, dispatch } of workerToBotMails) {
    if (mail.type === 'worker_done') {
      hasWorkerDone.add(dispatch.dispatchId)
    }
    const anchors = outboundByDispatch.get(dispatch.dispatchId) ?? []
    const mailAt = mail.createdAt
    const parent =
      (mailAt !== null ? anchors.toReversed().find((a) => a.at <= mailAt + 2_000) : undefined) ??
      anchors.at(-1) ?? {
        id: `dispatch:${dispatch.dispatchId}`,
        rootId: dispatchRootById.get(dispatch.dispatchId) ?? `dispatch:${dispatch.dispatchId}`,
        at: dispatch.createdAt
      }
    const { kind, badge, status } = workerMailBadgeAndKind(mail)
    const transfer: MessageMapTransfer = {
      id: `mail:${mail.id}`,
      rootId: parent.rootId,
      from: workerActorOf(dispatch),
      to: botActor,
      text: formatMailText(mail.subject, mail.body),
      subject: mail.subject.trim() || undefined,
      at: mailAt,
      order: Math.max(mailAt ?? parent.at, parent.at + 1),
      sequence: mail.sequence,
      after: [parent.id],
      kind,
      dispatchId: dispatch.dispatchId,
      badge,
      ...(status ? { status } : {})
    }
    transfers.push(transfer)
    emittedWorkerByMailId.set(mail.id, transfer)
    emittedWorkerTransfers.push(transfer)
  }

  for (const { mail, dispatch } of deferredReplies) {
    const q = mail.threadId ? emittedWorkerByMailId.get(mail.threadId) : undefined
    const parentId = q?.id ?? `dispatch:${dispatch.dispatchId}`
    const rootId = q?.rootId ?? dispatchRootById.get(dispatch.dispatchId) ?? `mail:${mail.id}`
    transfers.push({
      id: `mail:${mail.id}`,
      rootId,
      from: botActor,
      to: workerActorOf(dispatch),
      text: formatMailText(mail.subject, mail.body),
      subject: mail.subject.trim() || undefined,
      at: mail.createdAt,
      order: Math.max(mail.createdAt ?? 0, (q?.order ?? dispatch.createdAt) + 1),
      sequence: mail.sequence,
      after: [parentId],
      kind: 'reply',
      dispatchId: dispatch.dispatchId,
      badge: '回复提问'
    })
  }

  for (const d of dispatches) {
    if (
      hasWorkerDone.has(d.dispatchId) ||
      (d.status !== 'completed' && d.status !== 'failed' && d.status !== 'circuit_broken') ||
      !d.result?.trim()
    ) {
      continue
    }
    const parent = outboundByDispatch.get(d.dispatchId)?.at(-1)
    if (!parent) {
      continue
    }
    const parsed = formatTaskResultText(d.result)
    const failed = parsed.failed || d.status === 'failed'
    const transfer: MessageMapTransfer = {
      id: `result:${d.dispatchId}`,
      rootId: parent.rootId,
      from: workerActorOf(d),
      to: botActor,
      text: parsed.text,
      ...(parsed.subject ? { subject: parsed.subject } : {}),
      at: d.completedAt,
      order: Math.max(d.completedAt ?? parent.at, parent.at + 1),
      after: [parent.id],
      kind: 'report',
      dispatchId: d.dispatchId,
      badge: failed ? '执行失败' : '汇报完成',
      status: failed ? 'failed' : 'completed'
    }
    transfers.push(transfer)
    emittedWorkerTransfers.push(transfer)
  }

  transfers.push(
    ...collectBotReportTransfers({
      turns,
      botActor,
      ownerActor: OWNER_ACTOR,
      emittedWorkerTransferByMailId: emittedWorkerByMailId,
      emittedWorkerTransfers
    })
  )

  return {
    botId: input.bot.botId,
    botName: input.bot.botName,
    chatId: input.chatId,
    chatTitle: input.chatTitle,
    transfers: mergeMessageMapTransfers([], transfers)
  }
}
