import { withTaskTicket } from '../../shared/gemini-task/task-queue'
import { verifyBinding, type TaskBinding } from '../../shared/gemini-task/task-registry'
import type { GeminiWorkerOptions } from './gemini-task-worker-store'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import path from 'node:path'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import {
  createJob,
  jobDirectory,
  jsonRecord,
  loadJob,
  readJson,
  resultFor,
  pickupPrompt,
  type GeminiTaskModel
} from '../../shared/gemini-task/task-directory'
import { DeliveryNotAttemptedError, runJob } from '../../shared/gemini-task/task-runner'
import { geminiTaskHelper, sendGeminiTask } from './gemini-task-transport'
import { bindTaskSlot, geminiWorkerOptions, settleGeminiWorker } from './gemini-task-worker-store'

export type GeminiRuntime = Pick<
  OrcaRuntimeService,
  'getOrchestrationDb' | 'getRuntimeId' | 'notifyMessageArrived'
>
const monitors = new WeakMap<OrchestrationDb, Map<string, AbortController>>()

function activeMonitors(db: OrchestrationDb): Map<string, AbortController> {
  let active = monitors.get(db)
  if (!active) {
    active = new Map()
    monitors.set(db, active)
    const owned = active
    db.onClose(() => {
      for (const stop of owned.values()) {
        stop.abort()
      }
      owned.clear()
    })
  }
  return active
}

export async function reconcileGeminiWorker(
  runtime: GeminiRuntime,
  dispatchId: string
): Promise<void> {
  const db = runtime.getOrchestrationDb()
  const config = geminiWorkerOptions(db.getWorkerDispatch(dispatchId))
  if (!config || 'pending' in config) {
    return
  }
  const dir = await jobDirectory(config.root, dispatchId)
  const result = await resultFor(dir, await loadJob(dir))
  if (result) {
    const mailbox = settleGeminiWorker(db, dispatchId, result)
    if (mailbox) {
      runtime.notifyMessageArrived(mailbox, 'worker_done')
    }
  }
}

export async function monitorGeminiWorker(
  runtime: GeminiRuntime,
  dispatchId: string,
  launch?: { slots: TaskBinding[]; workspace: string; instruction: string; model?: GeminiTaskModel },
  onStarted?: () => void
): Promise<void> {
  const db = runtime.getOrchestrationDb()
  const active = activeMonitors(db)
  if (active.has(dispatchId)) {
    return
  }
  const stop = new AbortController()
  active.set(dispatchId, stop)
  const check = () => {
    stop.signal.throwIfAborted()
    if (!launch || db.getWorkerDispatch(dispatchId)?.state !== 'starting') {
      stop.abort()
      stop.signal.throwIfAborted()
    }
  }
  const queue = {
    dispatchId,
    signal: stop.signal,
    check,
    onWait: (stage: string) => {
      db.recordWorkerStage({ dispatchId, stage })
      console.info('[gemini-task]', dispatchId, stage)
      onStarted?.()
    }
  }
  const monitor = async (config: GeminiWorkerOptions) => {
    const slot = { ...config, id: config.slotId, spoolRoot: config.root }
    await runJob(
      config.root,
      dispatchId,
      {
        send: async (job, prompt) => {
          check()
          if (job.taskTitle !== config.taskTitle) {
            throw new DeliveryNotAttemptedError('Task identity changed')
          }
          await sendGeminiTask(
            geminiTaskHelper(),
            job.taskTitle,
            config.folderName,
            prompt,
            'send',
            config.allowForeground,
            job.model
          )
        }
      },
      {
        timeoutMs: config.resultTimeoutMs,
        reconcileOnly: !launch,
        withDelivery: (send) =>
          withTaskTicket('ui', [slot], queue, async () => {
            check()
            if (launch) {
              await verifyBinding(slot, launch.workspace).catch((error: unknown) => {
                throw new DeliveryNotAttemptedError(String(error))
              })
            }
            check()
            await send()
          }),
        signal: stop.signal,
        onState: (state) => {
          if (stop.signal.aborted) {
            return
          }
          const worker = db.getWorkerDispatch(dispatchId)
          if (state.status === 'submitted' && worker?.state === 'starting') {
            db.markWorkerDispatchReady(dispatchId)
            onStarted?.()
          }
          db.recordWorkerStage({
            dispatchId,
            stage: `gemini_${state.status}`,
            ...(state.detail ? { lastError: state.detail } : {})
          })
        }
      }
    )
    if (!stop.signal.aborted) {
      await reconcileGeminiWorker(runtime, dispatchId)
    }
  }
  let bound = false
  try {
    const current = geminiWorkerOptions(db.getWorkerDispatch(dispatchId))
    if (!current) {
      throw new Error('Not a Gemini Task worker')
    }
    if (!launch) {
      if ('pending' in current) {
        throw new DeliveryNotAttemptedError('Restart before slot assignment; no automatic resend')
      }
      bound = true
      await monitor(current)
      return
    }
    await withTaskTicket('slot', launch.slots, queue, async (slot) => {
      check()
      await verifyBinding(slot, launch.workspace)
      await createJob(
        slot.spoolRoot,
        launch.instruction,
        slot.taskTitle,
        dispatchId,
        launch.model ?? current.model
      )
      check()
      const config = bindTaskSlot(db, dispatchId, slot)
      console.info('[gemini-task]', dispatchId, 'assigned', slot.id ?? slot.taskTitle)
      db.recordWorkerStage({ dispatchId, stage: 'gemini_queued' })
      bound = true
      await monitor(config)
    })
  } catch (error) {
    if (!stop.signal.aborted) {
      const worker = db.getWorkerDispatch(dispatchId)
      if (worker?.state === 'starting' && (!bound || error instanceof DeliveryNotAttemptedError)) {
        db.failWorkerStart(dispatchId, 'gemini_not_sent', String(error))
      } else if (worker?.state === 'starting') {
        db.markWorkerStartUnknown(dispatchId, 'gemini_delivery_unknown', String(error))
      } else {
        db.recordWorkerStage({
          dispatchId,
          stage: 'gemini_reconciliation_required',
          lastError: String(error)
        })
      }
    }
  } finally {
    active.delete(dispatchId)
    onStarted?.()
  }
}

export function recoverGeminiWorkers(runtime: GeminiRuntime): void {
  const db = runtime.getOrchestrationDb()
  for (const row of db.db
    .prepare(
      "SELECT dispatch_id FROM worker_dispatches WHERE json_extract(start_options, '$.agent') = 'gemini-task' AND state IN ('starting','ready','start_unknown','stop_unknown')"
    )
    .all()) {
    const record = jsonRecord(row)
    if (typeof record.dispatch_id === 'string') {
      void monitorGeminiWorker(runtime, record.dispatch_id).catch(console.warn)
    }
  }
}

export async function readGeminiWorker(runtime: GeminiRuntime, dispatchId: string) {
  await reconcileGeminiWorker(runtime, dispatchId)
  const db = runtime.getOrchestrationDb()
  const worker = db.getWorkerDispatch(dispatchId)
  const config = geminiWorkerOptions(worker)
  if (!config) {
    throw new Error('Not a Gemini Task worker')
  }
  const dispatch = db.getDispatchContextById(dispatchId)
  const dir = 'pending' in config ? undefined : await jobDirectory(config.root, dispatchId)
  return {
    dispatch: dispatch ? { ...dispatch, taskId: dispatch.task_id, runId: dispatch.run_id } : null,
    worker: worker
      ? {
          dispatchId,
          state: worker.state,
          stage: worker.stage,
          worktreeId: worker.worktree_id,
          lastError: worker.last_error
        }
      : undefined,
    geminiTask: {
      ...config,
      stage: worker?.stage,
      state: dir ? await readJson(path.join(dir, 'state.json')) : undefined,
      result: dir ? await resultFor(dir, await loadJob(dir)) : undefined,
      model: config.model,
      effort: 'high',
      effortVerified: false
    }
  }
}

export async function stopGeminiWorker(runtime: GeminiRuntime, dispatchId: string) {
  const prior = runtime.getOrchestrationDb().getWorkerDispatch(dispatchId)
  if (prior && ['succeeded', 'failed', 'stopped', 'abandoned'].includes(prior.state)) {
    return { dispatchId, state: prior.state, alreadySettled: true, processAction: 'none' as const }
  }
  await reconcileGeminiWorker(runtime, dispatchId)
  const db = runtime.getOrchestrationDb()
  const waiting = db.getWorkerDispatch(dispatchId)
  if (
    waiting?.state === 'starting' &&
    (waiting.stage.startsWith('gemini_waiting_') || waiting.stage === 'gemini_queued')
  ) {
    activeMonitors(db).get(dispatchId)?.abort()
    db.failWorkerStart(dispatchId, 'gemini_not_sent', 'Cancelled before submission')
    return {
      dispatchId,
      state: 'failed',
      alreadySettled: false,
      processAction: 'none',
      reason: 'Cancelled before submission'
    }
  }
  const begun = db.beginWorkerStop(dispatchId, runtime.getRuntimeId())
  if (begun.disposition === 'already_settled') {
    return {
      dispatchId,
      state: begun.worker.state,
      alreadySettled: true,
      processAction: 'none' as const
    }
  }
  activeMonitors(db).get(dispatchId)?.abort()
  let cancel = 'Cancellation withheld: task ownership could not be verified'
  const config = geminiWorkerOptions(db.getWorkerDispatch(dispatchId))
  if (config && !('pending' in config)) {
    try {
      const dir = await jobDirectory(config.root, dispatchId)
      const helper = geminiTaskHelper()
      await withTaskTicket(
        'ui',
        [{ ...config, spoolRoot: config.root, id: config.slotId }],
        { dispatchId },
        () =>
          sendGeminiTask(helper, config.taskTitle, config.folderName, pickupPrompt(dir), 'cancel')
      )
      cancel = 'Cancellation requested through AX on the verified latest Task turn'
    } catch (error) {
      cancel = `Cancellation not confirmed: ${String(error)}`
    }
  }
  const reason = `${cancel}. Orca monitoring cancelled; Gemini desktop execution is not proven stopped. The Task reservation remains until a matching result is reconciled. No automatic resend or process kill.`
  db.markWorkerStopUnknown(dispatchId, reason)
  return {
    dispatchId,
    state: 'stop_unknown' as const,
    alreadySettled: false,
    processAction: 'none' as const,
    lastError: reason
  }
}
