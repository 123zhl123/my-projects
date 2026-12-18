import path from 'node:path'
import { setTimeout } from 'node:timers/promises'
import {
  jobDirectory,
  loadJob,
  pickupPrompt,
  readJson,
  resultFor,
  rootDirectory,
  setState,
  jsonRecord,
  hasErrorCode,
  atomicJson
} from './task-directory'
import type { Job, Result, State } from './task-directory'
import { acquireTaskSession } from './task-session-lease'

export type Transport = {
  send(job: Job, prompt: string): Promise<void>
}
export class DeliveryNotAttemptedError extends Error {}
export type RunOptions = {
  timeoutMs?: number
  intervalMs?: number
  onState?: (state: State) => void
  signal?: AbortSignal
  leaseBase?: string
  withDelivery?: (send: () => Promise<void>) => Promise<void>
  reconcileOnly?: boolean
}

export async function runJob(
  root: string,
  id: string,
  transport: Transport,
  options: RunOptions = {}
): Promise<Result | undefined> {
  const timeoutMs = options.timeoutMs ?? 120_000
  const intervalMs = options.intervalMs ?? 1000
  if (
    !Number.isFinite(timeoutMs) ||
    timeoutMs <= 0 ||
    !Number.isFinite(intervalMs) ||
    intervalMs <= 0
  ) {
    throw new Error('Invalid wait duration')
  }
  const base = await rootDirectory(root)
  const dir = await jobDirectory(base, id)
  const job = await loadJob(dir)
  const release = options.reconcileOnly
    ? undefined
    : await acquireTaskSession(base, job, options.leaseBase)
  const update = async (status: State['status'], detail?: string): Promise<void> => {
    const state = await setState(dir, status, detail)
    options.onState?.(state)
  }
  try {
    options.signal?.throwIfAborted()
    const existing = await resultFor(dir, job)
    if (existing) {
      await update(existing.status)
      return existing
    }
    if (!options.reconcileOnly) {
      const activeFile = path.join(base, 'active.json')
      let active: { id: string } | undefined
      try {
        const record = jsonRecord(await readJson(activeFile))
        if (typeof record.id !== 'string') {
          throw new Error('Invalid active job identity')
        }
        active = { id: record.id }
      } catch (error) {
        if (!hasErrorCode(error, 'ENOENT')) {
          throw error
        }
      }
      if (active && active.id !== id) {
        const previousDir = await jobDirectory(base, active.id)
        const previousResult = await resultFor(previousDir, await loadJob(previousDir))
        const previousState = jsonRecord(await readJson(path.join(previousDir, 'state.json')))
        if (!previousResult && previousState.status !== 'queued') {
          throw new Error(
            `Task session still owns ${active.id}; reconcile it before dispatching another job`
          )
        }
      }
    }
    const state = jsonRecord(await readJson(path.join(dir, 'state.json')))
    if (typeof state.status !== 'string') {
      throw new Error('Invalid persisted status')
    }
    if (state.status === 'queued') {
      if (options.reconcileOnly) {
        throw new DeliveryNotAttemptedError('Restart recovery never resends queued requests')
      }
      const send = async () => {
        await atomicJson(path.join(base, 'active.json'), { id: job.id, taskTitle: job.taskTitle })
        options.signal?.throwIfAborted()
        await update('dispatching')
        try {
          options.signal?.throwIfAborted()
          await transport.send(job, pickupPrompt(dir))
        } catch (error) {
          await update(
            error instanceof DeliveryNotAttemptedError ? 'queued' : 'uncertain',
            String(error)
          )
          throw error
        }
        await update('submitted')
      }
      await (options.withDelivery ? options.withDelivery(send) : send())
    } else if (!['dispatching', 'submitted', 'uncertain', 'timed_out'].includes(state.status)) {
      throw new Error('Invalid persisted state; refusing automatic resend')
    }
    const deadline = Date.now() + timeoutMs
    do {
      const result = await resultFor(dir, job)
      if (result) {
        await update(result.status)
        return result
      }
      await setTimeout(Math.min(intervalMs, Math.max(1, deadline - Date.now())), undefined, {
        signal: options.signal
      })
    } while (Date.now() < deadline)
    await update(
      'timed_out',
      'No matching result; no automatic resend. Re-run to reconcile a late result.'
    )
    return undefined
  } finally {
    await release?.()
  }
}
