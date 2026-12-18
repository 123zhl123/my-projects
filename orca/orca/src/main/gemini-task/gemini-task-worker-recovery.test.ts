import { expect, test } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import {
  atomicJson,
  createJob,
  jobDirectory,
  setState
} from '../../shared/gemini-task/task-directory'
import { readGeminiWorker, stopGeminiWorker } from './gemini-task-worker-service'

test('restart and unproven stop retain ownership and a late result settles exactly once', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'gemini-restart-'))
  let db = new OrchestrationDb(path.join(root, 'orchestration.db'))
  try {
    const { dispatch } = db.createStartingWorkerDispatch({
      creator: { kind: 'system' },
      maxDepth: 10,
      taskRunId: 'run_legacy_local',
      taskSpec: 'sum',
      runtimeEpoch: 'before-restart',
      startOptions: {
        agent: 'gemini-task',
        root,
        taskTitle: 'Bound Task',
        folderName: 'test',
        resultTimeoutMs: 1000
      }
    })
    const job = await createJob(root, 'sum', 'Bound Task', dispatch.id)
    const dir = await jobDirectory(root, dispatch.id)
    await setState(dir, 'submitted')
    db.markWorkerDispatchReady(dispatch.id)
    db.close()
    db = new OrchestrationDb(path.join(root, 'orchestration.db'))
    const runtime = {
      getOrchestrationDb: () => db,
      getRuntimeId: () => 'after-restart',
      notifyMessageArrived: () => {}
    }
    expect((await stopGeminiWorker(runtime, dispatch.id)).state).toBe('stop_unknown')
    expect(db.getWorkerDispatch(dispatch.id)?.state).toBe('stop_unknown')
    await atomicJson(path.join(dir, 'result.json'), {
      version: 1,
      id: job.id,
      nonce: job.nonce,
      status: 'succeeded',
      summary: '20'
    })
    expect((await readGeminiWorker(runtime, dispatch.id)).worker?.state).toBe('succeeded')
    expect((await readGeminiWorker(runtime, dispatch.id)).worker?.state).toBe('succeeded')
    expect(
      db.db.prepare("SELECT COUNT(*) AS count FROM messages WHERE type='worker_done'").get()
    ).toEqual({ count: 1 })
  } finally {
    db.close()
    await rm(root, { recursive: true, force: true })
  }
})
