import { afterEach, beforeEach, expect, test } from 'vitest'
import { mkdtemp, mkdir, realpath, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { atomicJson, createJob, jobDirectory, setState } from './task-directory'
import { loadSlots, routeSlots } from './task-registry'
import { slotStatus, withTaskTicket } from './task-queue'
import { runJob } from './task-runner'

let home: string
beforeEach(async () => {
  home = await realpath(await mkdtemp(path.join(tmpdir(), 'task-scheduler-')))
})
afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

const slots = ['A', 'B'].map((id) => ({
  id,
  taskTitle: id,
  folderName: 'workspace',
  spoolRoot: id
}))
function gate() {
  let open = () => {}
  const promise = new Promise<void>((resolve) => {
    open = resolve
  })
  return { open, promise }
}

test('existing and newly created worktree paths route by real directory and component boundaries', async () => {
  const registry = ['~/', '~/Desktop', '~/my-projects'].map((rootPath, i) => ({
    ...slots[0],
    rootPath,
    spoolRoot: path.join(rootPath, 'spool'),
    taskTitle: String(i),
    id: String(i)
  }))
  for (const slot of registry) {
    await mkdir(path.join(home, slot.spoolRoot.slice(2)), { recursive: true })
  }
  await mkdir(path.join(home, '.orca'))
  await atomicJson(path.join(home, '.orca', 'gemini-task-slots.json'), registry)
  const pool = await loadSlots(home)
  const ids = async (p: string) =>
    (await routeSlots(pool, path.join(home, p))).map((slot) => slot.id)
  const created = 'orca/workspaces/repo/child'
  await expect(ids(created)).rejects.toThrow()
  await mkdir(path.join(home, created), { recursive: true })
  await mkdir(path.join(home, 'Desktop-old'))
  await symlink(path.join(home, created), path.join(home, 'Desktop', 'link'), 'dir')
  expect(await ids('Desktop/link')).toEqual(['0'])
  expect(await ids('Desktop-old')).toEqual(['0'])
  expect(await ids('Desktop')).toEqual(['1'])
  expect(await ids('my-projects')).toEqual(['2'])
  expect(await ids(created)).toEqual(['0'])
  await expect(routeSlots(pool, path.join(home, created), '2')).rejects.toThrow(/authorized/)
  await atomicJson(path.join(home, '.orca', 'gemini-task-slots.json'), [...registry, registry[0]])
  await expect(loadSlots(home)).rejects.toThrow(/Duplicate/)
})

test('automatic slots fill independently, FIFO waiters resume on release, pinning never switches', async () => {
  const a = gate(),
    b = gate(),
    first = gate(),
    second = gate()
  const order: string[] = []
  const start = (
    dispatchId: string,
    hold: ReturnType<typeof gate>,
    entered: ReturnType<typeof gate>
  ) =>
    withTaskTicket('slot', slots, { home, dispatchId }, async (slot) => {
      order.push(dispatchId + slot.taskTitle)
      entered.open()
      await hold.promise
    })
  const one = start('1', a, first)
  await first.promise
  const two = start('2', b, second)
  await second.promise
  const waiting = gate()
  const waits: string[] = []
  const next = (dispatchId: string, pinned = false) =>
    withTaskTicket(
      'slot',
      pinned ? slots.slice(0, 1) : slots,
      {
        home,
        dispatchId,
        onWait: (stage) => {
          waits.push(stage)
          if (waits.length === 2) {
            waiting.open()
          }
        }
      },
      async (slot) => {
        order.push(dispatchId + slot.taskTitle)
      }
    )
  const third = next('3'),
    fourth = next('4'),
    pinned = next('5', true)
  await waiting.promise
  expect(waits[0]).toBe('gemini_waiting_slot position=1 ahead=1/A,2/B')
  await waiting.promise
  expect(waits[1]).toContain('position=2')
  expect((await slotStatus(slots[0], home)).owner).toBe('1')
  b.open()
  await Promise.all([two, third, fourth])
  expect(order).toEqual(['1A', '2B', '3B', '4B'])
  a.open()
  await Promise.all([one, pinned])
  expect(order.at(-1)).toBe('5A')
})

test('UI tickets serialize sends but let background turns overlap, even after a rejected send', async () => {
  const release = gate(),
    background = gate()
  const events: string[] = []
  const waiting = gate()
  const waits: string[] = []
  const submit = async (dispatchId: string) => {
    await withTaskTicket(
      'ui',
      slots,
      {
        home,
        dispatchId,
        onWait: (stage) => {
          waits.push(stage)
          if (waits.length === 2) {
            waiting.open()
          }
        }
      },
      async () => {
        events.push(`start ${dispatchId}`)
        if (dispatchId === '1') {
          await release.promise
        }
        if (dispatchId === '2') {
          throw new Error('not sent')
        }
        events.push(`end ${dispatchId}`)
      }
    )
    if (dispatchId === '1') {
      await background.promise
    }
  }
  const one = submit('1'),
    two = expect(submit('2')).rejects.toThrow('not sent'),
    three = submit('3')
  await waiting.promise
  expect(waits).toEqual([
    'gemini_waiting_ui position=1 ahead=1/A',
    'gemini_waiting_ui position=2 ahead=1/A'
  ])
  release.open()
  await Promise.all([two, three])
  expect(events).toEqual(['start 1', 'end 1', 'start 2', 'start 3', 'end 3'])
  background.open()
  await one
})

test('recovery never sends queued or uncertain jobs, and requires a matching nonce', async () => {
  const job = await createJob(home, 'task', 'Task')
  const dir = await jobDirectory(home, job.id)
  const recover = () =>
    runJob(
      home,
      job.id,
      {
        send: async () => {
          throw new Error('unexpected delivery')
        }
      },
      { reconcileOnly: true, timeoutMs: 1 }
    )
  await expect(recover()).rejects.toThrow(/never resends/)
  await setState(dir, 'uncertain')
  expect(await recover()).toBeUndefined()
  await atomicJson(path.join(dir, 'result.json'), { ...job, status: 'succeeded', summary: 'late' })
  expect((await recover())?.summary).toBe('late')
})
