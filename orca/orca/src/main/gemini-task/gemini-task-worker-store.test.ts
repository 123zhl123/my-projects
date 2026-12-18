import { expect, test } from 'vitest'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { settleGeminiWorker } from './gemini-task-worker-store'

test('one validated result atomically settles a managed dispatch and sends one completion mail', () => {
  const db = new OrchestrationDb(':memory:')
  try {
    const { dispatch, task } = db.createStartingWorkerDispatch({
      creator: { kind: 'system' },
      maxDepth: 10,
      taskRunId: 'run_legacy_local',
      taskSpec: 'sum',
      startOptions: { agent: 'gemini-task' }
    })
    db.markWorkerDispatchReady(dispatch.id)
    const result = {
      version: 1,
      id: dispatch.id,
      nonce: 'checked-at-directory-boundary',
      status: 'succeeded',
      summary: '10'
    } as const
    expect(settleGeminiWorker(db, dispatch.id, result)).toBe('run:run_legacy_local')
    expect(settleGeminiWorker(db, dispatch.id, result)).toBeUndefined()
    expect(db.getTask(task.id)?.status).toBe('completed')
    expect(db.getWorkerDispatch(dispatch.id)?.state).toBe('succeeded')
    expect(
      db.db.prepare("SELECT COUNT(*) AS count FROM messages WHERE type = 'worker_done'").get()
    ).toEqual({ count: 1 })
    const msg = db.db
      .prepare("SELECT payload FROM messages WHERE type = 'worker_done'")
      .get() as { payload: string }
    expect(JSON.parse(msg.payload).model).toBe('carbon')
  } finally {
    db.close()
  }
})

test('custom arbitrary model persists in worker_done payload', () => {
  const db = new OrchestrationDb(':memory:')
  try {
    const { dispatch } = db.createStartingWorkerDispatch({
      creator: { kind: 'system' },
      maxDepth: 10,
      taskRunId: 'run_legacy_local',
      taskSpec: 'sum',
      startOptions: { agent: 'gemini-task', model: 'hydrogen' }
    })
    db.markWorkerDispatchReady(dispatch.id)
    settleGeminiWorker(db, dispatch.id, {
      version: 1,
      id: dispatch.id,
      nonce: 'n',
      status: 'succeeded',
      summary: 'ok'
    })
    const msg = db.db
      .prepare("SELECT payload FROM messages WHERE type = 'worker_done'")
      .get() as { payload: string }
    expect(JSON.parse(msg.payload).model).toBe('hydrogen')
  } finally {
    db.close()
  }
})
