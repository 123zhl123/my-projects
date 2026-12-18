import type {
  AgentJournalMessageItem,
  AgentJournalRenderItem
} from '../agent-session/journal/agent-session-journal-types'
import { isRootAgentJournalItem } from '../agent-session/journal/agent-session-journal-producer'
import { readAgentJournalTurn } from '../agent-session/lifecycle/records/agent-session-turn-record'
import { isStructuredAgentSessionCommandEntry } from '../agent-session/requests/structured-agent-session-command-entry'
import { structuredAgentTurnAnchors } from '../native-chat/transcript/turns/native-chat-turn-membership'
import { isQuietBotResult, quietBotResultText } from '../bot-quiet-result'
import type { MessageMapTransfer, MessageMapTransferStatus } from './bot-group-message-map'
import type {
  BotChatMessageMapDispatch,
  BotChatMessageMapJournal,
  BotChatMessageMapMail
} from './bot-chat-message-map'

export type ExtractedChatTurn = {
  key: string
  index: number
  humanInputs: { itemId: string; text: string; at: number }[]
  mailNoticeMessageIds: string[]
  agentStartDispatchIds: string[]
  assistantTexts: string[]
  startedAt: number | null
  completedAt: number | null
  assistantAt: number | null
}

function extractMessageText(body: AgentJournalMessageItem): string {
  const parts: string[] = []
  let hasImage = false
  for (const block of body.blocks) {
    if (block.type === 'text') {
      const trimmed = block.text.trim()
      if (trimmed) {
        parts.push(trimmed)
      }
    } else if (block.type === 'image-ref') {
      hasImage = true
    }
  }
  const combined = parts.join('\n\n').trim()
  if (combined) {
    return isQuietBotResult(combined) ? quietBotResultText(combined).trim() : combined
  }
  return hasImage ? '图片消息' : ''
}

export function parseJsonObject(value: string | null): Record<string, unknown> | null {
  if (!value) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

export function readStringField(
  obj: Record<string, unknown> | null,
  keys: readonly string[]
): string | null {
  if (!obj) {
    return null
  }
  for (const key of keys) {
    const value = obj[key]
    if (typeof value === 'string' && value.trim()) {
      return value.trim()
    }
  }
  return null
}

export function formatMailText(subject: string, body: string): string {
  const cleanSubject = subject.trim()
  const cleanBody = body.trim()
  if (cleanBody && cleanSubject && !cleanBody.startsWith(cleanSubject)) {
    return `${cleanSubject}\n${cleanBody}`
  }
  return cleanBody || cleanSubject
}

export function formatTaskResultText(
  result: string
): { text: string; failed: boolean; subject?: string } {
  const parsed = parseJsonObject(result)
  const subject = readStringField(parsed, ['subject'])
  const body = readStringField(parsed, ['body'])
  const outcome = readStringField(parsed, ['outcome'])
  const text = parsed ? formatMailText(subject ?? '', body ?? '') || result.trim() : result.trim()
  return {
    text,
    failed: outcome === 'failed',
    ...(subject ? { subject } : {})
  }
}

function isRootUserMessage(item: AgentJournalRenderItem): boolean {
  return (
    item.body.kind === 'message' &&
    item.body.role === 'user' &&
    isRootAgentJournalItem(item) &&
    !isStructuredAgentSessionCommandEntry(item.body)
  )
}

function isRootAssistantMessage(item: AgentJournalRenderItem): boolean {
  return (
    item.body.kind === 'message' &&
    item.body.role === 'assistant' &&
    isRootAgentJournalItem(item)
  )
}

export function extractChatJournalTurns(journal: BotChatMessageMapJournal): ExtractedChatTurn[] {
  const { items, submissions } = journal
  if (items.length === 0) {
    return []
  }

  const orderedItems = [...items].sort(
    (a, b) => a.sequence - b.sequence || (a.sequenceIndex ?? 0) - (b.sequenceIndex ?? 0)
  )
  const anchors = structuredAgentTurnAnchors(orderedItems, submissions)
  const openerToTurnIds = new Map<string, string[]>()
  for (const [turnId, openerId] of anchors) {
    openerToTurnIds.set(openerId, [...(openerToTurnIds.get(openerId) ?? []), turnId])
  }

  const turnsByKey = new Map<string, ExtractedChatTurn>()
  const turnOrder: ExtractedChatTurn[] = []
  const ensureTurn = (key: string, startedAt?: number | null): ExtractedChatTurn => {
    const existing = turnsByKey.get(key)
    if (existing) {
      if (startedAt !== undefined && startedAt !== null) {
        existing.startedAt =
          existing.startedAt === null ? startedAt : Math.min(existing.startedAt, startedAt)
      }
      return existing
    }
    const created: ExtractedChatTurn = {
      key,
      index: turnOrder.length,
      humanInputs: [],
      mailNoticeMessageIds: [],
      agentStartDispatchIds: [],
      assistantTexts: [],
      startedAt: startedAt ?? null,
      completedAt: null,
      assistantAt: null
    }
    turnsByKey.set(key, created)
    turnOrder.push(created)
    return created
  }

  let currentTurn: ExtractedChatTurn | null = null
  const scopedTurnIdOf = (item: AgentJournalRenderItem): string | null =>
    item.turnScope?.kind === 'turn' ? item.turnScope.turnItemId : null

  for (const item of orderedItems) {
    const lifecycle = isRootAgentJournalItem(item) ? readAgentJournalTurn(item.body) : null
    if (lifecycle) {
      const turn = ensureTurn(item.itemId, lifecycle.startedAt ?? lifecycle.requestedAt ?? item.observedAt)
      if (lifecycle.completedAt !== undefined) {
        turn.completedAt =
          turn.completedAt === null
            ? lifecycle.completedAt
            : Math.max(turn.completedAt, lifecycle.completedAt)
      }
      currentTurn = turn
      continue
    }

    if (isRootUserMessage(item) && item.body.kind === 'message') {
      const anchoredTurnId = scopedTurnIdOf(item) ?? openerToTurnIds.get(item.itemId)?.[0]
      const turn = ensureTurn(anchoredTurnId ?? `implicit:${item.itemId}`, item.observedAt)
      currentTurn = turn
      if (!item.body.from) {
        const text = extractMessageText(item.body)
        if (text) {
          turn.humanInputs.push({ itemId: item.itemId, text, at: item.observedAt })
        }
      } else if (
        item.body.from.kind === 'agent' &&
        item.body.from.orchestration?.message === 'mail-notice'
      ) {
        for (const notice of item.body.from.orchestration.messages) {
          if (!turn.mailNoticeMessageIds.includes(notice.messageId)) {
            turn.mailNoticeMessageIds.push(notice.messageId)
          }
        }
      }
      continue
    }

    if (item.body.kind === 'agent-start') {
      const scoped = scopedTurnIdOf(item)
      const turn = scoped ? ensureTurn(scoped, item.observedAt) : currentTurn
      if (turn && !turn.agentStartDispatchIds.includes(item.body.dispatchId)) {
        turn.agentStartDispatchIds.push(item.body.dispatchId)
      }
      continue
    }

    if (isRootAssistantMessage(item) && item.body.kind === 'message') {
      const scoped = scopedTurnIdOf(item)
      const turn = scoped ? ensureTurn(scoped, item.observedAt) : currentTurn
      if (turn) {
        const text = extractMessageText(item.body)
        if (text) {
          turn.assistantTexts.push(text)
          const replyAt = item.body.completedAt ?? item.observedAt
          turn.assistantAt = turn.assistantAt === null ? replyAt : Math.max(turn.assistantAt, replyAt)
        }
      }
    }
  }

  return turnOrder
}

export function findTurnAtTimestamp(
  turns: readonly ExtractedChatTurn[],
  timestamp: number | null
): ExtractedChatTurn | null {
  if (timestamp === null || turns.length === 0) {
    return null
  }
  let candidate: ExtractedChatTurn | null = null
  for (let i = 0; i < turns.length; i += 1) {
    const turn = turns[i]!
    const start = turn.startedAt
    if (start === null) {
      continue
    }
    const nextStart = turns[i + 1]?.startedAt ?? null
    const end =
      turn.completedAt !== null
        ? Math.max(turn.completedAt, turn.assistantAt ?? turn.completedAt)
        : nextStart !== null
          ? nextStart
          : Number.POSITIVE_INFINITY
    if (timestamp >= start - 2_000 && timestamp <= end + 2_000) {
      candidate = turn
    } else if (timestamp >= start - 2_000 && (nextStart === null || timestamp < nextStart - 500)) {
      candidate = turn
    }
  }
  return candidate
}

export function resolveWorkerRootIds(
  dispatches: readonly BotChatMessageMapDispatch[]
): Map<string, string> {
  const byId = new Map(dispatches.map((dispatch) => [dispatch.dispatchId, dispatch]))
  const roots = new Map<string, string>()
  for (const dispatch of dispatches) {
    let cursor: BotChatMessageMapDispatch | undefined = dispatch
    const seen = new Set<string>()
    while (cursor && !seen.has(cursor.dispatchId)) {
      seen.add(cursor.dispatchId)
      const parentId = cursor.followUpOfDispatchId ?? cursor.retryOfDispatchId
      if (!parentId || !byId.has(parentId)) {
        break
      }
      cursor = byId.get(parentId)
    }
    roots.set(dispatch.dispatchId, cursor?.dispatchId ?? dispatch.dispatchId)
  }
  return roots
}

export function workerMailBadgeAndKind(mail: BotChatMessageMapMail): {
  kind: MessageMapTransfer['kind']
  badge: string
  status?: MessageMapTransferStatus
} {
  const payload = parseJsonObject(mail.payload)
  const outcome = readStringField(payload, ['outcome'])
  switch (mail.type) {
    case 'worker_done':
      return outcome === 'failed'
        ? { kind: 'report', badge: '执行失败', status: 'failed' }
        : { kind: 'report', badge: '汇报完成', status: 'completed' }
    case 'question':
      return { kind: 'question', badge: '提问', status: 'waiting' }
    case 'escalation':
      return { kind: 'escalation', badge: '上报阻塞', status: 'waiting' }
    case 'decision_gate':
      return { kind: 'question', badge: '等待决策', status: 'waiting' }
    case 'merge_ready':
      return { kind: 'status', badge: '可合并' }
    case 'handoff':
      return { kind: 'handoff', badge: '交接' }
    default:
      return { kind: 'status', badge: '进度汇报' }
  }
}
