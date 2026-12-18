import { expect, test, vi } from 'vitest'
import { spawnProcess } from '@orca/process-host'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { once } from 'node:events'
import { withTaskTicket } from '../../shared/gemini-task/task-queue'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import {
  monitorGeminiWorker,
  readGeminiWorker,
  stopGeminiWorker
} from './gemini-task-worker-service'

const slot = { id: 'slot', taskTitle: 'Task', folderName: 'folder', spoolRoot: 'spool' }

test('a live process keeps an expired UI lease until it exits, then waiters take over in order', async () => {
  const home = await mkdtemp(path.join(tmpdir(), 'task-process-'))
  const child = spawnProcess({
    program: process.execPath,
    args: [
      '--require',
      'tsx/cjs',
      '-e',
      `
   const {withTaskTicket}=require('./src/shared/gemini-task/task-queue.ts')
   withTaskTicket('ui',[JSON.parse(process.argv[2])],{home:process.argv[1],dispatchId:'other'},async()=>{
     process.stdout.write('locked')
     process.stdin.resume()
     process.stdin.on('end',()=>process.exit(0))
     await new Promise(()=>{})
   })
  `,
      home,
      JSON.stringify(slot)
    ],
    stdio: 'pipe'
  })
  const done = once(child, 'close')
  const stop = new AbortController()
  try {
    const ready = await Promise.race([once(child.stdout, 'data'), done])
    expect(String(ready[0])).toBe('locked')
    const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
    const db = new DatabaseSync(path.join(home, '.orca', 'gemini-task-ui-queue', 'queue.sqlite'))
    db.exec('UPDATE tickets SET expires=0')
    db.close()
    const events: string[] = []
    const enter = (dispatchId: string) =>
      withTaskTicket(
        'ui',
        [slot],
        { home, dispatchId, signal: stop.signal, onWait: (stage) => events.push(stage) },
        async () => {
          events.push(dispatchId)
        }
      )
    const first = enter('first'),
      second = enter('second')
    await vi.waitFor(() => expect(events.length).toBe(2))
    expect(events).toEqual([
      'gemini_waiting_ui position=1 ahead=other/slot',
      'gemini_waiting_ui position=2 ahead=other/slot'
    ])
    child.stdin.end()
    await done
    await Promise.all([first, second])
    expect(events.filter((event) => !event.startsWith('gemini_waiting_ui'))).toEqual([
      'first',
      'second'
    ])
  } finally {
    stop.abort()
    child.stdin.end()
    await done
    await rm(home, { recursive: true, force: true })
  }
})

test.skipIf(process.platform === 'win32')(
  'queued dispatch is readable and cancellable before binding, restart never replays it',
  async () => {
    const home = await realpath(await mkdtemp(path.join(tmpdir(), 'task-dispatch-')))
    const db = new OrchestrationDb(':memory:')
    const runtime = {
      getOrchestrationDb: () => db,
      getRuntimeId: () => 'new',
      notifyMessageArrived: () => {}
    }
    const create = () =>
      db.createStartingWorkerDispatch({
        creator: { kind: 'system' },
        maxDepth: 10,
        taskRunId: 'run_legacy_local',
        taskSpec: 'task',
        runtimeEpoch: 'old',
        startOptions: { agent: 'gemini-task', pending: true, resultTimeoutMs: 1000 }
      }).dispatch.id
    try {
      vi.stubEnv('HOME', home)
      expect(homedir()).toBe(home)
      await withTaskTicket('slot', [slot], { home, dispatchId: 'prior' }, async () => {
        const id = create()
        let monitor: Promise<void> | undefined
        await new Promise<void>((resolve) => {
          monitor = monitorGeminiWorker(
            runtime,
            id,
            { slots: [slot], workspace: home, instruction: 'test' },
            resolve
          )
        })
        expect((await readGeminiWorker(runtime, id)).geminiTask.stage).toBe(
          'gemini_waiting_slot position=1 ahead=prior/slot'
        )
        await stopGeminiWorker(runtime, id)
        await monitor
        expect(db.getWorkerDispatch(id)?.stage).toBe('gemini_not_sent')
      })
      await withTaskTicket('ui', [slot], { home, dispatchId: 'ui-owner' }, async () => {
        const id = create()
        let monitor: Promise<void> | undefined
        await new Promise<void>((resolve) => {
          monitor = monitorGeminiWorker(
            runtime,
            id,
            { slots: [{ ...slot, spoolRoot: home }], workspace: home, instruction: 'test' },
            resolve
          )
        })
        expect((await readGeminiWorker(runtime, id)).geminiTask).toMatchObject({
          slotId: 'slot',
          stage: 'gemini_waiting_ui position=1 ahead=ui-owner/slot',
          state: { status: 'queued' }
        })
        await stopGeminiWorker(runtime, id)
        await monitor
        expect(db.getWorkerDispatch(id)?.stage).toBe('gemini_not_sent')
      })
      const interrupted = create()
      await monitorGeminiWorker(runtime, interrupted)
      expect(db.getWorkerDispatch(interrupted)?.state).toBe('failed')
      expect(
        db.db.prepare("SELECT count(*) AS n FROM messages WHERE type='worker_done'").get()
      ).toEqual({ n: 0 })
    } finally {
      vi.unstubAllEnvs()
      db.close()
      await rm(home, { recursive: true, force: true })
    }
  }
)
