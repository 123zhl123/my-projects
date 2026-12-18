import { createHash, randomUUID } from 'node:crypto'
import { mkdir, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import {
  atomicJson,
  hasErrorCode,
  jobDirectory,
  jsonRecord,
  loadJob,
  readJson,
  resultFor
} from './task-directory'
import type { Job } from './task-directory'

export function processExists(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return !hasErrorCode(error, 'ESRCH')
  }
}

export async function acquireTaskSession(
  root: string,
  job: Job,
  leaseBase?: string
): Promise<() => Promise<void>> {
  const { requestedBase, key } = sessionPath(job.taskTitle, leaseBase)
  await mkdir(requestedBase, { recursive: true, mode: 0o700 })
  const dir = path.join(await realpath(requestedBase), key)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  if ((await realpath(dir)) !== dir) {
    throw new Error('Symlinked Task session directory refused')
  }
  const lock = path.join(dir, 'lease')
  const token = randomUUID()
  const staging = `${lock}.pending-${token}`
  await mkdir(staging, { mode: 0o700 })
  try {
    await writeFile(path.join(staging, 'owner.json'), JSON.stringify({ pid: process.pid, token }), {
      flag: 'wx',
      mode: 0o600
    })
    try {
      // Publish the owner and lease together. A crash cannot leave an empty lock.
      await rename(staging, lock)
    } catch (error) {
      if (!hasErrorCode(error, 'EEXIST') && !hasErrorCode(error, 'ENOTEMPTY')) {
        throw error
      }
      const owner = jsonRecord(await readJson(path.join(lock, 'owner.json')))
      if (
        typeof owner.pid !== 'number' ||
        owner.pid <= 0 ||
        !Number.isInteger(owner.pid) ||
        processExists(owner.pid)
      ) {
        throw new Error('Gemini Task session has a live or unverifiable lease owner')
      }
      const abandoned = `${lock}.orphan-${token}`
      await rename(lock, abandoned)
      await rm(abandoned, { recursive: true })
      await rename(staging, lock)
    }
  } catch (error) {
    await rm(staging, { recursive: true, force: true })
    throw error
  }
  const release = async (): Promise<void> => {
    const owner = jsonRecord(await readJson(path.join(lock, 'owner.json')))
    if (owner.token !== token) {
      throw new Error('Task lease ownership changed')
    }
    await rename(lock, staging)
    await rm(staging, { recursive: true })
  }
  try {
    const activeFile = path.join(dir, 'active.json')
    const busy = await reservedBy(activeFile, root, job.id)
    if (busy) {
      throw new Error(`Gemini Task still owns ${busy}; reconcile its result before another job`)
    }
    await atomicJson(activeFile, { root, id: job.id, nonce: job.nonce })
    return release
  } catch (error) {
    await release()
    throw error
  }
}

function sessionPath(title: string, leaseBase?: string) {
  return {
    key: createHash('sha256').update(title).digest('hex'),
    requestedBase: leaseBase ?? path.join(homedir(), '.orca', 'gemini-task-sessions')
  }
}

async function reservedBy(file: string, root?: string, id?: string): Promise<string | undefined> {
  let active
  try {
    active = jsonRecord(await readJson(file))
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) {
      return
    }
    throw error
  }
  if (typeof active.root !== 'string' || typeof active.id !== 'string') {
    throw new Error('Invalid Task session reservation')
  }
  if (active.root === root && active.id === id) {
    return
  }
  const previous = await jobDirectory(active.root, active.id)
  const state = jsonRecord(await readJson(path.join(previous, 'state.json')))
  if (state.status !== 'queued' && !(await resultFor(previous, await loadJob(previous)))) {
    return active.id
  }
  return undefined
}

export async function taskOwner(title: string, leaseBase?: string): Promise<string | undefined> {
  const { key, requestedBase } = sessionPath(title, leaseBase)
  const dir = path.join(requestedBase, key)
  const busy = await reservedBy(path.join(dir, 'active.json'))
  if (busy) {
    return busy
  }
  try {
    const owner = jsonRecord(await readJson(path.join(dir, 'lease', 'owner.json')))
    if (typeof owner.pid !== 'number' || owner.pid <= 0 || !Number.isInteger(owner.pid)) {
      throw new Error('Invalid Task lease')
    }
    if (processExists(owner.pid)) {
      return `pid-${owner.pid}`
    }
  } catch (error) {
    if (!hasErrorCode(error, 'ENOENT')) {
      throw error
    }
  }
  return undefined
}
