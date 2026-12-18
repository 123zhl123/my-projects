import {
  formatOrcaSessionAddress,
  isOrcaSessionId
} from '../../shared/agent-session/identity/orca-session-address'
import type {
  AgentJournalRenderItem,
  AgentJournalSubmission
} from '../../shared/agent-session/journal/agent-session-journal-types'
import type {
  BotChatMessageMapDispatch,
  BotChatMessageMapMail
} from '../../shared/bots/bot-chat-message-map'
import type { MessageMapTransferStatus } from '../../shared/bots/bot-group-message-map'
import type { OrchestrationSessionWorker } from '../../shared/orchestration-session-workers'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { exposeUtcTimestamp } from '../runtime/orchestration/db/utc-timestamp'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { readDispatchWorkers } from '../runtime/rpc/methods/orchestration/worker/session-workers-method'
import { workerStartOptionsAgent } from '../runtime/orchestration/workers/launch/worker-launch-observation'

function parseSqliteUtcMs(value: unknown): number | null {
  if (typeof value !== 'string' || !value.trim()) {
    return null
  }
  const stamp = Date.parse(exposeUtcTimestamp(value) ?? value)
  return Number.isFinite(stamp) ? stamp : null
}

function asStringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function liveStatusFromDispatch(
  status: BotChatMessageMapDispatch['status'],
  lastFailure: string | null,
  worker: OrchestrationSessionWorker | undefined
): MessageMapTransferStatus {
  if (worker) {
    if (worker.pendingQuestion) {
      return 'waiting'
    }
    switch (worker.state) {
      case 'working':
      case 'unverifiable':
        return 'running'
      case 'completed':
        return 'completed'
      case 'failed':
        return 'failed'
      case 'stopped':
        return 'stopped'
    }
  }
  if (status === 'pending' || status === 'dispatched') {
    return 'running'
  }
  if (status === 'completed') {
    return 'completed'
  }
  return lastFailure === 'stopped' || lastFailure === 'abandoned' ? 'stopped' : 'failed'
}

export async function readChatDispatches(
  runtime: OrcaRuntimeService,
  db: OrchestrationDb,
  sessionIds: readonly string[],
  paneKeys: readonly string[]
): Promise<{
  dispatches: BotChatMessageMapDispatch[]
  dispatchIds: string[]
  runIds: string[]
  workerHandles: string[]
}> {
  const rows = db.db
    .prepare(
      `SELECT d.id, d.run_id, d.task_id, d.status, d.last_failure,
              d.assignee_handle, d.assignee_pane_key, d.assignee_orca_session_id,
              d.follow_up_of_dispatch_id, d.retry_of_dispatch_id,
              d.dispatched_at, d.completed_at, d.created_at,
              t.task_title, t.display_name, t.spec, t.result,
              w.agent_terminal_handle, w.start_options,
              CASE WHEN json_valid(w.start_options)
                THEN json_extract(w.start_options, '$.launch.effective.agent') END AS effective_agent
       FROM dispatch_contexts d
       LEFT JOIN tasks t ON t.id = d.task_id
       LEFT JOIN worker_dispatches w ON w.dispatch_id = d.id
       WHERE d.creator_orca_session_id IN (SELECT value FROM json_each(?1))
          OR d.creator_pane_key IN (SELECT value FROM json_each(?2))
       ORDER BY d.rowid ASC`
    )
    .all(JSON.stringify(sessionIds), JSON.stringify(paneKeys))

  const dispatchIds = rows.flatMap((row) =>
    typeof row === 'object' && row !== null && 'id' in row && typeof row.id === 'string'
      ? [row.id]
      : []
  )
  const liveWorkers =
    dispatchIds.length > 0
      ? await readDispatchWorkers(runtime, dispatchIds, { lostTerminalsEnded: true }).catch(
          () => [] as OrchestrationSessionWorker[]
        )
      : []
  const liveById = new Map(liveWorkers.map((worker) => [worker.dispatchId, worker]))

  const dispatches: BotChatMessageMapDispatch[] = []
  const runIdSet = new Set<string>()
  const workerHandleSet = new Set<string>()

  for (const raw of rows) {
    if (typeof raw !== 'object' || raw === null || !('id' in raw) || typeof raw.id !== 'string') {
      continue
    }
    const row = raw as Record<string, unknown>
    const dispatchId = String(row.id)
    const taskId = String(row.task_id ?? '')
    const runId = String(row.run_id ?? '')
    if (runId) {
      runIdSet.add(runId)
    }
    const status = (asStringOrNull(row.status) ?? 'pending') as BotChatMessageMapDispatch['status']
    const lastFailure = asStringOrNull(row.last_failure)
    const live = liveById.get(dispatchId)
    const assigneeSessionId = asStringOrNull(row.assignee_orca_session_id)
    const handles = [
      `dispatch:${dispatchId}`,
      asStringOrNull(row.assignee_handle),
      asStringOrNull(row.agent_terminal_handle),
      assigneeSessionId && isOrcaSessionId(assigneeSessionId)
        ? formatOrcaSessionAddress(assigneeSessionId)
        : assigneeSessionId,
      live?.address ?? null
    ].filter((value): value is string => Boolean(value))
    for (const handle of handles) {
      workerHandleSet.add(handle)
    }
    dispatches.push({
      dispatchId,
      taskId,
      runId,
      title:
        live?.title || asStringOrNull(row.task_title) || asStringOrNull(row.display_name) || taskId,
      spec: typeof row.spec === 'string' ? row.spec : '',
      status,
      liveState: liveStatusFromDispatch(status, lastFailure, live),
      lastFailure,
      result: asStringOrNull(row.result),
      agent:
        asStringOrNull(row.effective_agent) ??
        live?.agent ??
        workerStartOptionsAgent(asStringOrNull(row.start_options) ?? '{}'),
      createdAt: parseSqliteUtcMs(row.created_at) ?? 0,
      dispatchedAt: parseSqliteUtcMs(row.dispatched_at),
      completedAt: parseSqliteUtcMs(row.completed_at),
      followUpOfDispatchId: asStringOrNull(row.follow_up_of_dispatch_id),
      retryOfDispatchId: asStringOrNull(row.retry_of_dispatch_id),
      workerHandles: [...new Set(handles)]
    })
  }

  for (const raw of db.db
    .prepare(
      `SELECT id FROM runs
       WHERE coordinator_orca_session_id IN (SELECT value FROM json_each(?1))
          OR coordinator_pane_key IN (SELECT value FROM json_each(?2))`
    )
    .all(JSON.stringify(sessionIds), JSON.stringify(paneKeys))) {
    if (typeof raw === 'object' && raw !== null && 'id' in raw && typeof raw.id === 'string') {
      runIdSet.add(raw.id)
    }
  }

  return { dispatches, dispatchIds, runIds: [...runIdSet], workerHandles: [...workerHandleSet] }
}

export function readChatOrchestrationMails(
  db: OrchestrationDb,
  botAddresses: readonly string[],
  workerAddresses: readonly string[],
  dispatchIds: readonly string[]
): BotChatMessageMapMail[] {
  if (dispatchIds.length === 0) {
    return []
  }
  const rows = db.db
    .prepare(
      `SELECT m.id, m.run_id, m.from_handle, m.to_handle, m.subject, m.body,
              m.type, m.thread_id, m.payload, m.sequence, m.created_at, m.sender_pane_key,
              q.dispatch_id AS question_dispatch_id
       FROM messages m
       LEFT JOIN question_threads q ON q.message_id = m.id
       WHERE m.type != 'heartbeat'
         AND (
           (m.from_handle IN (SELECT value FROM json_each(?1))
            AND m.to_handle IN (SELECT value FROM json_each(?2)))
           OR
           (m.from_handle IN (SELECT value FROM json_each(?2))
            AND m.to_handle IN (SELECT value FROM json_each(?1)))
           OR
           (q.dispatch_id IN (SELECT value FROM json_each(?3)))
         )
       ORDER BY m.sequence ASC`
    )
    .all(JSON.stringify(botAddresses), JSON.stringify(workerAddresses), JSON.stringify(dispatchIds))

  const messages: BotChatMessageMapMail[] = []
  for (const raw of rows) {
    if (typeof raw !== 'object' || raw === null || !('id' in raw) || typeof raw.id !== 'string') {
      continue
    }
    const row = raw as Record<string, unknown>
    messages.push({
      id: String(row.id),
      runId: String(row.run_id ?? ''),
      fromHandle: String(row.from_handle ?? ''),
      toHandle: String(row.to_handle ?? ''),
      subject: typeof row.subject === 'string' ? row.subject : '',
      body: typeof row.body === 'string' ? row.body : '',
      type: (asStringOrNull(row.type) ?? 'status') as BotChatMessageMapMail['type'],
      threadId: asStringOrNull(row.thread_id),
      payload: asStringOrNull(row.payload),
      sequence: Number(row.sequence ?? 0),
      createdAt: parseSqliteUtcMs(row.created_at),
      senderPaneKey: asStringOrNull(row.sender_pane_key),
      questionDispatchId: asStringOrNull(row.question_dispatch_id)
    })
  }
  return messages
}

export async function readSessionJournalWindow(
  sessionId: string
): Promise<{ items: AgentJournalRenderItem[]; submissions: AgentJournalSubmission[] }> {
  const host = getStructuredAgentSessionHost()
  if (!host) {
    return { items: [], submissions: [] }
  }
  try {
    const reads = await host.journalReads(sessionId)
    if (!reads) {
      return { items: [], submissions: [] }
    }
    for (const turns of [200, 80, 30]) {
      try {
        const window = await reads.operationWindow({ latestTurns: turns, withoutToolOutput: true })
        return { items: window.snapshot.items, submissions: window.snapshot.submissions }
      } catch {
        // Retry smaller turn window when payload exceeds worker frame cap.
      }
    }
    const shapeWindow = await reads.operationWindow({ latestTurns: 120, turnShape: true })
    return { items: shapeWindow.snapshot.items, submissions: shapeWindow.snapshot.submissions }
  } catch {
    return { items: [], submissions: [] }
  }
}
