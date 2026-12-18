import { mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { processExists, taskOwner } from './task-session-lease'
import type { TaskBinding } from './task-registry'

const waiters = new Set<() => void>()
const leaseMs = 45_000
type QueueOptions = {
  dispatchId: string
  signal?: AbortSignal
  check?: () => void
  onWait?: (stage: string) => void
  home?: string
}

let admissions = Promise.resolve()
function openQueue(home = homedir()) {
  const opening = admissions.then(async () => {
    const dir = path.join(home, '.orca', 'gemini-task-ui-queue')
    await mkdir(dir, { recursive: true, mode: 0o700 })
    const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
    const db = new DatabaseSync(path.join(dir, 'queue.sqlite'))
    db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS tickets(
      seq INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, dispatch TEXT, pid INTEGER,
      expires INTEGER, choices TEXT, held TEXT, label TEXT
    )`)
    return db
  })
  admissions = opening.then(
    () => {},
    () => {}
  )
  return opening
}

type Ticket = {
  seq: number
  dispatch: string
  pid: number
  expires: number
  choices: string
  held: string | null
  label: string
}
function tickets(db: Awaited<ReturnType<typeof openQueue>>, kind: string): Ticket[] {
  const rows = db.prepare('SELECT * FROM tickets WHERE kind=? ORDER BY seq').all(kind)
  return rows.flatMap((row) => {
    const ticket = {
      seq: Number(row.seq),
      dispatch: String(row.dispatch),
      pid: Number(row.pid),
      expires: Number(row.expires),
      choices: String(row.choices),
      held: row.held === null ? null : String(row.held),
      label: String(row.label)
    }
    if (ticket.expires <= Date.now() && !processExists(ticket.pid)) {
      db.prepare('DELETE FROM tickets WHERE seq=? AND expires=?').run(ticket.seq, ticket.expires)
      return []
    }
    return [ticket]
  })
}

function wake(): void {
  for (const resume of waiters) {
    resume()
  }
}

function wait(signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const resume = () => {
      clearTimeout(timer)
      waiters.delete(resume)
      signal?.removeEventListener('abort', resume)
      resolve()
    }
    const timer = setTimeout(resume, 300)
    waiters.add(resume)
    signal?.addEventListener('abort', resume, { once: true })
  })
}

export async function slotStatus(slot: TaskBinding, home = homedir()) {
  const db = await openQueue(home)
  try {
    const held = tickets(db, 'slot').find((row) => row.held === slot.taskTitle)
    const owner =
      held?.dispatch ??
      (await taskOwner(slot.taskTitle, path.join(home, '.orca', 'gemini-task-sessions')))
    return { ...slot, busy: Boolean(owner), owner }
  } finally {
    db.close()
  }
}

export async function withTaskTicket<T>(
  kind: 'slot' | 'ui',
  slots: TaskBinding[],
  options: QueueOptions,
  run: (slot: TaskBinding) => Promise<T>
): Promise<T> {
  if (!slots.length) {
    throw new Error('Missing Gemini Task slots')
  }
  const db = await openQueue(options.home)
  const key = (slot: TaskBinding) => (kind === 'ui' ? 'ui' : slot.taskTitle)
  const choices = slots.map(key)
  const label = (slot: TaskBinding) => slot.id ?? slot.taskTitle
  const seq = db
    .prepare('INSERT INTO tickets(kind,dispatch,pid,expires,choices,label) VALUES(?,?,?,?,?,?)')
    .run(
      kind,
      options.dispatchId,
      process.pid,
      Date.now() + leaseMs,
      JSON.stringify(choices),
      slots.map(label).join(',')
    ).lastInsertRowid
  let renewAt = Date.now() + leaseMs / 3
  let lastStage = ''
  try {
    for (;;) {
      options.signal?.throwIfAborted()
      options.check?.()
      if (Date.now() >= renewAt) {
        db.prepare('UPDATE tickets SET expires=? WHERE seq=?').run(Date.now() + leaseMs, seq)
        renewAt = Date.now() + leaseMs / 3
      }
      const owners: string[] = []
      let position = 1
      for (const slot of slots) {
        const name = key(slot)
        db.exec('BEGIN IMMEDIATE')
        try {
          const rows = tickets(db, kind)
          const ahead = rows.filter(
            (row) => row.seq < seq && JSON.parse(row.choices).includes(name)
          )
          const holder = rows.find((row) => row.held === name)
          position = Math.max(position, 1 + ahead.length)
          const blocker = holder ?? ahead[0]
          if (blocker) {
            owners.push(`${blocker.dispatch}/${blocker.label}`)
            db.exec('COMMIT')
            continue
          }
          if (
            !db
              .prepare('UPDATE tickets SET held=?, label=? WHERE seq=?')
              .run(name, label(slot), seq).changes
          ) {
            throw new Error('Lost Gemini queue ticket')
          }
          db.exec('COMMIT')
        } catch (error) {
          db.exec('ROLLBACK')
          throw error
        }
        // Check durable reservations after claiming, so a finishing owner cannot race this read.
        const busy =
          kind === 'slot'
            ? await taskOwner(
                name,
                options.home ? path.join(options.home, '.orca', 'gemini-task-sessions') : undefined
              )
            : undefined
        options.signal?.throwIfAborted()
        if (!busy) {
          db.prepare("UPDATE tickets SET choices='[]',expires=? WHERE seq=?").run(
            Date.now() + leaseMs,
            seq
          )
          wake()
          return await run(slot)
        }
        owners.push(`${busy}/${label(slot)}`)
        db.prepare('UPDATE tickets SET held=NULL WHERE seq=?').run(seq)
      }
      const stage = `gemini_waiting_${kind} position=${position} ahead=${[...new Set(owners)].join(',')}`
      if (stage !== lastStage) {
        options.onWait?.(stage)
        lastStage = stage
      }
      await wait(options.signal)
    }
  } finally {
    try {
      db.prepare('DELETE FROM tickets WHERE seq=?').run(seq)
    } finally {
      db.close()
      wake()
    }
  }
}
