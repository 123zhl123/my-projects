import type { TaskBinding } from '../../shared/gemini-task/task-registry'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import type { WorkerDispatchRow } from '../runtime/orchestration/db/orchestration-records'
import {
  DEFAULT_GEMINI_TASK_MODEL,
  jsonRecord,
  normalizeGeminiTaskModel,
  type GeminiTaskModel,
  type Result
} from '../../shared/gemini-task/task-directory'

export type GeminiWorkerOptions = {
  allowForeground?: boolean
  agent: 'gemini-task'
  model: GeminiTaskModel
  slotId?: string
  rootPath?: string
  root: string
  taskTitle: string
  folderName: string
  resultTimeoutMs: number
}

function resolvePersistedModel(raw: Record<string, unknown>): GeminiTaskModel {
  const direct = normalizeGeminiTaskModel(raw.model)
  if (direct) {
    return direct
  }
  if (raw.launch && typeof raw.launch === 'object' && !Array.isArray(raw.launch)) {
    const effective = (raw.launch as Record<string, unknown>).effective
    if (effective && typeof effective === 'object' && !Array.isArray(effective)) {
      const m = normalizeGeminiTaskModel((effective as Record<string, unknown>).model)
      if (m) {
        return m
      }
    }
  }
  return DEFAULT_GEMINI_TASK_MODEL
}

export function geminiWorkerOptions(
  worker: WorkerDispatchRow | undefined
): GeminiWorkerOptions | { pending: true; model: GeminiTaskModel } | undefined {
  if (!worker) {
    return undefined
  }
  const raw = jsonRecord(JSON.parse(worker.start_options))
  if (raw.agent !== 'gemini-task') {
    return undefined
  }
  const model = resolvePersistedModel(raw)
  if (raw.pending === true) {
    return { pending: true, model }
  }
  if (
    typeof raw.root !== 'string' ||
    typeof raw.taskTitle !== 'string' ||
    typeof raw.folderName !== 'string' ||
    typeof raw.resultTimeoutMs !== 'number'
  ) {
    throw new Error('Invalid persisted Gemini Task worker configuration')
  }
  return {
    agent: 'gemini-task',
    allowForeground: raw.allowForeground === true,
    model,
    root: raw.root,
    slotId: typeof raw.slotId === 'string' ? raw.slotId : undefined,
    rootPath: typeof raw.rootPath === 'string' ? raw.rootPath : undefined,
    taskTitle: raw.taskTitle,
    folderName: raw.folderName,
    resultTimeoutMs: raw.resultTimeoutMs
  }
}

export function settleGeminiWorker(
  db: OrchestrationDb,
  dispatchId: string,
  result: Result
): string | undefined {
  const dispatch = db.getDispatchContextById(dispatchId)
  if (!dispatch || !['pending', 'dispatched'].includes(dispatch.status)) {
    return undefined
  }
  const outcome = result.status === 'succeeded' ? 'succeeded' : 'failed'
  const mailbox = dispatch.creator_dispatch_id
    ? `dispatch:${dispatch.creator_dispatch_id}`
    : `run:${dispatch.run_id}`
  const persisted = db.getWorkerDispatch(dispatchId)
  let model: GeminiTaskModel = DEFAULT_GEMINI_TASK_MODEL
  try {
    model = geminiWorkerOptions(persisted)?.model ?? DEFAULT_GEMINI_TASK_MODEL
  } catch {
    if (persisted) {
      try {
        model = resolvePersistedModel(jsonRecord(JSON.parse(persisted.start_options)))
      } catch {}
    }
  }
  db.commitWorkerDoneMessageMutation(() => {
    const settlement = db.settleWorkerReportInTransaction({
      taskId: dispatch.task_id,
      dispatchId,
      outcome,
      result: result.summary
    })
    if (settlement.action !== 'settled') {
      throw new Error(settlement.reason)
    }
    if (!settlement.duplicate) {
      db.insertMessage({
        from: `gemini-task:${dispatchId}`,
        to: mailbox,
        runId: dispatch.run_id,
        subject: `Gemini Task ${result.status}`,
        body: result.summary,
        type: 'worker_done',
        senderDispatchId: dispatchId,
        payload: JSON.stringify({
          taskId: dispatch.task_id,
          dispatchId,
          outcome,
          geminiStatus: result.status,
          model,
          effort: 'high',
          effortVerified: false
        })
      })
    }
  })
  return mailbox
}

export function bindTaskSlot(
  db: OrchestrationDb,
  dispatchId: string,
  slot: TaskBinding
): GeminiWorkerOptions {
  const binding = {
    root: slot.spoolRoot,
    taskTitle: slot.taskTitle,
    folderName: slot.folderName,
    slotId: slot.id,
    rootPath: slot.rootPath,
    pending: null
  }
  db.db
    .prepare(
      "UPDATE worker_dispatches SET start_options=json_patch(start_options, ?) WHERE dispatch_id=? AND state='starting'"
    )
    .run(JSON.stringify(binding), dispatchId)
  const config = geminiWorkerOptions(db.getWorkerDispatch(dispatchId))
  if (!config || 'pending' in config) {
    throw new Error('Failed to bind Task slot')
  }
  return config
}
