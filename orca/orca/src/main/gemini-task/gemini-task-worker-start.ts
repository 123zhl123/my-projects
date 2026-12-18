import type { RpcContext } from '../runtime/rpc/core'
export type WorkerStartContext = Pick<
  RpcContext,
  'runtime' | 'orchestrationMutation' | 'orchestrationCompatibilityEvidence' | 'orchestrationCaller'
>

export function warnWorkerItemFallback(error: unknown): void {
  console.warn('[orchestration] item fallback note failed', error)
}
import {
  directory,
  loadSlots,
  routeSlots,
  type TaskBinding
} from '../../shared/gemini-task/task-registry'
import { geminiWorkerOptions } from './gemini-task-worker-store'
import { resolveExistingWorkerWorkspace } from '../runtime/rpc/methods/orchestration/worker/start/placement/folder-worktree-placement'
import {
  resolveWorkerWorktreeCreationTarget,
  createWorkerWorktree
} from '../runtime/rpc/methods/orchestration/worker/start/placement/worker-worktree-creation'
import { watchStructuredWorkerSetup } from '../runtime/rpc/methods/orchestration/worker/start/readiness/worker-start-structured-setup-gate'
import {
  applyWaitForSetupOutcome,
  type WorkerEffect
} from '../runtime/rpc/methods/orchestration/worker/start/placement/worker-placement-topology'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { prepareWorkerStart } from '../runtime/rpc/methods/orchestration/worker/worker-start-method'
import { resolveDispatchCreator } from '../runtime/rpc/methods/orchestration/runs/dispatch-creator'
import { resolveDispatchCallerWorktreeId } from '../runtime/rpc/methods/orchestration/orchestration-caller-workspace'
import type { OrchestrationEntryCaller } from '../runtime/orchestration/addressing/orchestration-caller-identity'
import type { WorkerStartMutation } from '../runtime/rpc/methods/orchestration/worker/start/worker-start-mutation'
import { OrchestrationError } from '../runtime/orchestration/orchestration-error'
import { monitorGeminiWorker } from './gemini-task-worker-service'
import { geminiTaskHelper } from './gemini-task-transport'
import {
  DEFAULT_GEMINI_TASK_MODEL,
  geminiTaskModelLabel,
  normalizeGeminiTaskModel
} from '../../shared/gemini-task/task-directory'

export async function startGeminiTaskWorker(
  runtime: OrcaRuntimeService,
  prepared: Awaited<ReturnType<typeof prepareWorkerStart>>,
  caller: OrchestrationEntryCaller | undefined,
  mutation: WorkerStartMutation | undefined
) {
  const { params, bindRun, coordinator, taskDeps, existingTask, helperCreator } = prepared
  const refuse = (message: string): never => {
    throw new OrchestrationError('invalid_argument', message, { effectsApplied: false })
  }
  if (process.platform !== 'darwin' || params.on) {
    refuse(
      'gemini-task runs only on the local macOS execution host; run this command on the host that owns Gemini'
    )
  }
  const selector = params.worktree ?? 'current'
  const creating = selector === 'new-child' || selector === 'new-top-level'
  if (
    params.terminal ||
    params.crossStoreParent ||
    prepared.followUp ||
    (!creating && (params.name || params.repo || params.baseBranch || params.setup))
  ) {
    refuse(
      'Use a fresh Gemini Task dispatch without --terminal; creation flags require new-child or new-top-level'
    )
  }
  const model = normalizeGeminiTaskModel(params.model ?? DEFAULT_GEMINI_TASK_MODEL)
  if (!model || (params.effort ?? 'high') !== 'high') {
    refuse(
      'gemini-task expects a non-empty --model (default carbon; matches any Gemini desktop model menu choice or current) with --effort high (default), without an independent High check'
    )
  }
  const db = runtime.getOrchestrationDb()
  const {
    geminiTaskRoot: root,
    geminiTaskTitle: taskTitle,
    geminiFolderName: folderName,
    geminiSlot: slotId,
    geminiReuseDispatch: reuse
  } = params
  let slots: TaskBinding[]
  if (root || taskTitle || folderName) {
    if (!root || !taskTitle || !folderName || slotId || reuse) {
      return refuse(
        'Direct mode requires exactly --gemini-task-root, --gemini-task-title and --gemini-folder-name'
      )
    }
    slots = [{ spoolRoot: await directory(root), taskTitle, folderName }]
  } else if (reuse) {
    const previous = geminiWorkerOptions(db.getWorkerDispatch(reuse))
    if (slotId || !previous || 'pending' in previous) {
      return refuse('Expected a Gemini dispatch with an assigned slot and no --gemini-slot')
    }
    slots = previous.slotId
      ? (await loadSlots()).filter(
          (slot) =>
            slot.id === previous.slotId &&
            slot.taskTitle === previous.taskTitle &&
            slot.folderName === previous.folderName &&
            slot.spoolRoot === previous.root &&
            slot.rootPath === previous.rootPath
        )
      : [
          {
            spoolRoot: await directory(previous.root),
            taskTitle: previous.taskTitle,
            folderName: previous.folderName
          }
        ]
  } else {
    slots = (await loadSlots()).filter((slot) => !slotId || slot.id === slotId)
  }
  if (!slots.length) {
    refuse('No matching Gemini Task slots; check ~/.orca/gemini-task-slots.json')
  }
  const callerId = () => resolveDispatchCallerWorktreeId(runtime, params.from, caller)
  const target = creating
    ? await resolveWorkerWorktreeCreationTarget({
        runtime,
        requestedWorktree: selector,
        repo: params.repo,
        callerWorktreeId: selector === 'new-top-level' && params.repo ? '' : await callerId()
      })
    : undefined
  const existing = await resolveExistingWorkerWorkspace(
    runtime,
    target,
    selector === 'current' ? `id:${await callerId()}` : selector
  )
  const repo = await runtime.showRepo(target?.repoSelector ?? `id:${existing?.repoId}`)
  if (repo.executionHostId && repo.executionHostId !== 'local') {
    refuse('The Gemini desktop worker needs a local macOS workspace')
  }
  if (existing) {
    slots = await routeSlots(slots, existing.path)
  }
  geminiTaskHelper()
  const run = bindRun().run
  const { dispatch, task } = db.createStartingWorkerDispatch({
    creator: resolveDispatchCreator(runtime, params.from, caller),
    maxDepth: runtime.getNestedWorkerMaxDepth(),
    requiredCreatorDispatchId: helperCreator?.id,
    taskId: existingTask?.id,
    taskSpec: params.spec,
    taskRunId: run.id,
    taskTitle: params.taskTitle,
    taskDeps,
    taskParentId: params.parent ?? helperCreator?.task_id,
    taskCreatedByTerminalHandle: coordinator?.terminalHandle ?? undefined,
    taskCreatedByPaneKey: coordinator?.paneKey ?? undefined,
    taskCreatedByRunGeneration: run.consumer_generation,
    retryOf: params.retryOf,
    runtimeEpoch: runtime.getRuntimeId(),
    mutationReceipt: mutation,
    ...(params.origin ? { originRef: params.origin } : {}),
    ...(params.forQuestion ? { forMessageId: params.forQuestion } : {}),
    startOptions: {
      agent: 'gemini-task',
      model,
      pending: true,
      requestedWorktree: selector,
      allowForeground: params.geminiAllowForeground === true,
      resultTimeoutMs: params.geminiResultTimeoutMs ?? 600_000,
      launch: {
        requested: { agent: 'gemini-task', model, effort: 'high' },
        effective: { agent: 'gemini-task', model, effort: 'high' },
        effortVerified: false
      }
    }
  })
  const effects: WorkerEffect[] = []
  let worktreeId = existing?.id
  try {
    let workspacePath = existing?.path
    if (target) {
      const created = await createWorkerWorktree({
        runtime,
        db,
        dispatchId: dispatch.id,
        requestedWorktree: selector,
        target,
        params,
        withAgentTerminal: false,
        effects,
        orchestrationContext: { taskId: task.id, orchestrationRunId: run.id }
      })
      worktreeId = created.worktree.id
      workspacePath = created.worktree.path
      const setup = created.setupReceipt
      if (setup.startupPolicy === 'wait-for-setup') {
        if (setup.state === 'spawn_failed' || setup.state === 'failed') {
          throw new Error('Workspace setup failed')
        }
        if (setup.state === 'running') {
          const watch = watchStructuredWorkerSetup({ runtime, setup, effects })
          if (!watch) {
            throw new Error('Unable to observe workspace setup')
          }
          try {
            const wait = await watch.within(params.timeoutMs ?? 60000)
            applyWaitForSetupOutcome(setup, effects, wait)
            if (!wait.satisfied) {
              throw new Error(`Workspace setup failed: ${wait.status}`)
            }
          } finally {
            watch.dispose()
          }
        }
      }
    } else {
      effects.push({ kind: 'worktree', action: 'reused', id: worktreeId })
    }
    if (!workspacePath) {
      throw new Error('Missing workspace path')
    }
    const workspace = await directory(workspacePath)
    const candidates = await routeSlots(slots, workspace)
    db.recordWorkerStage({
      dispatchId: dispatch.id,
      stage: 'gemini_queued',
      worktreeId,
      effects,
      residualResources: []
    })
    await new Promise<void>((resolve, reject) => {
      void monitorGeminiWorker(
        runtime,
        dispatch.id,
        {
          slots: candidates,
          workspace,
          instruction: `Orca working directory: ${workspace}\n${task.spec}`,
          model
        },
        resolve
      ).catch(reject)
    })
  } catch (error) {
    db.failWorkerStart(dispatch.id, 'gemini_enqueue', String(error))
  }
  const worker = db.getWorkerDispatch(dispatch.id)
  return prepared.withRun({
    dispatchId: dispatch.id,
    taskId: task.id,
    state:
      worker?.state === 'succeeded'
        ? 'ready'
        : worker?.state === 'start_unknown'
          ? 'outcome_unknown'
          : worker?.state,
    stage: worker?.stage,
    lastError: worker?.last_error ?? undefined,
    worktreeId,
    keepOpenByDefault: false,
    launch: { effective: { agent: 'gemini-task', model, effort: 'high' } },
    agent: 'gemini-task',
    model,
    effort: 'high',
    effortVerified: false,
    terminalHandle: null,
    effects,
    residualResources:
      worker?.state === 'failed'
        ? effects.filter((effect) => effect.action?.startsWith('created'))
        : [],
    warning:
      model.toLowerCase() === 'current'
        ? 'Independent High control is unavailable; keeping current Gemini model. The Gemini Task session is reused; it is not an Orca terminal.'
        : `Independent High control is unavailable; model "${geminiTaskModelLabel(model)}" is matched dynamically against the Gemini model menu. The Gemini Task session is reused; it is not an Orca terminal.`
  })
}
