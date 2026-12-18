import assert from 'node:assert/strict'
import { test } from 'vitest'
import { mkdtemp, rm, symlink } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { atomicJson, createJob, jobDirectory, resultFor } from './task-directory'
import { DeliveryNotAttemptedError, runJob as runRealJob } from './task-runner'

test('cancelled monitoring reserves the Task across spools until a late matching result', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'gemini-cross-spool-'))
  try {
    const other = path.join(root, 'other')
    const first = await createJob(root, 'one', 'Shared Task', 'one')
    assert.equal(first.model, 'carbon')
    const second = await createJob(other, 'two', 'Shared Task', 'two', 'hydrogen')
    assert.equal(second.model, 'hydrogen')
    const leaseBase = path.join(root, 'leases')
    const stop = new AbortController()
    await assert.rejects(
      runRealJob(
        root,
        first.id,
        { send: async () => {} },
        {
          leaseBase,
          signal: stop.signal,
          onState: (state) => {
            if (state.status === 'submitted') {
              stop.abort()
            }
          }
        }
      )
    )
    await assert.rejects(
      runRealJob(
        other,
        second.id,
        {
          send: async () => {
            assert.fail('Task already reserved')
          }
        },
        { leaseBase }
      ),
      /still owns one/
    )
    await atomicJson(path.join(await jobDirectory(root, first.id), 'result.json'), {
      version: 1,
      id: first.id,
      nonce: first.nonce,
      status: 'succeeded',
      summary: 'late'
    })
    assert.equal(
      (
        await runRealJob(
          root,
          first.id,
          {
            send: async () => {
              assert.fail('must not resend')
            }
          },
          { leaseBase }
        )
      )?.summary,
      'late'
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

const runJob: typeof runRealJob = (root, id, transport, options) =>
  runRealJob(root, id, transport, { leaseBase: path.join(root, 'test-leases'), ...options })

test('delivery is never retried after uncertainty; late results reconcile before next job', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'gemini-protocol-'))
  try {
    const first = await createJob(root, 'first', 'Bound Task', 'first')
    const next = await createJob(root, 'next', 'Bound Task', 'next')
    await assert.rejects(
      runJob(root, first.id, {
        send: async () => {
          throw new DeliveryNotAttemptedError('busy preflight')
        }
      }),
      /busy preflight/
    )
    let sends = 0
    await assert.rejects(
      runJob(root, first.id, {
        send: async () => {
          sends++
          throw new Error('lost acknowledgement')
        }
      }),
      /lost acknowledgement/
    )
    const transport = {
      send: async () => {
        sends++
      }
    }
    assert.equal(
      await runJob(root, first.id, transport, { timeoutMs: 5, intervalMs: 1 }),
      undefined
    )
    await assert.rejects(runJob(root, next.id, transport), /still owns first/)
    assert.equal(sends, 1)
    const dir = await jobDirectory(root, first.id)
    await atomicJson(path.join(dir, 'result.json'), {
      version: 1,
      id: first.id,
      nonce: 'stale',
      status: 'succeeded',
      summary: 'stale'
    })
    await assert.rejects(resultFor(dir, first), /stale/)
    await atomicJson(path.join(dir, 'result.json'), {
      version: 1,
      id: first.id,
      nonce: first.nonce,
      status: 'blocked',
      summary: 'missing input'
    })
    assert.equal((await runJob(root, first.id, transport))?.status, 'blocked')
    assert.equal(sends, 1)
    await runJob(root, next.id, {
      send: async () => {
        sends++
        const nextDir = await jobDirectory(root, next.id)
        await atomicJson(path.join(nextDir, 'result.json'), {
          version: 1,
          id: next.id,
          nonce: next.nonce,
          status: 'succeeded',
          summary: 'done'
        })
      }
    })
    assert.equal(sends, 2)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('session identity, traversal, symlinks and concurrent dispatch are fenced', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'gemini-boundary-'))
  const outside = await mkdtemp(path.join(os.tmpdir(), 'gemini-outside-'))
  try {
    await assert.rejects(createJob(root, 'one', 'Bound Task', '../escape'), /Invalid/)
    const job = await createJob(root, 'one', 'Bound Task', 'one')
    await assert.rejects(createJob(root, 'two', 'Other Task', 'two'), /bound to another/)
    await symlink(outside, path.join(root, 'jobs', 'linked'))
    await assert.rejects(jobDirectory(root, 'linked'), /Symlinked/)
    let release!: () => void
    let started!: () => void
    const entered = new Promise<void>((resolve) => {
      started = resolve
    })
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    const running = runJob(
      root,
      job.id,
      {
        send: async () => {
          started()
          await pending
        }
      },
      { timeoutMs: 5, intervalMs: 1 }
    )
    await entered
    await assert.rejects(
      runJob(root, job.id, {
        send: async () => {
          assert.fail('concurrent send')
        }
      }),
      /live or unverifiable/
    )
    release()
    await running
  } finally {
    await rm(root, { recursive: true, force: true })
    await rm(outside, { recursive: true, force: true })
  }
})
