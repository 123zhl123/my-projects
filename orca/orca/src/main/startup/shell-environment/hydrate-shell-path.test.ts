import { afterEach, expect, it, vi } from 'vitest'
import {
  _resetHydrateShellPathCache,
  hydrateShellPath,
  type HydrationResult
} from './hydrate-shell-path'

afterEach(() => {
  vi.restoreAllMocks()
  _resetHydrateShellPathCache()
})

it.each(['timeout', 'spawn_error', 'empty_path'] as const)(
  'shares a failed %s probe until cooldown, then shares one recovery probe',
  async (failureReason) => {
    let now = 1000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    const recovery = Promise.withResolvers<HydrationResult>()
    let attempts = 0
    const options = {
      shellOverride: '/test-shell',
      spawner: async (): Promise<HydrationResult> => {
        attempts++
        return attempts === 1 ? { ok: false, segments: [], failureReason } : recovery.promise
      }
    }
    const failed = hydrateShellPath(options)
    expect(hydrateShellPath(options)).toBe(failed)
    expect(await failed).toEqual({ ok: false, segments: [], failureReason })
    now += 29_999
    expect(hydrateShellPath(options)).toBe(failed)
    expect(attempts).toBe(1)

    now++
    const retried = hydrateShellPath(options)
    expect(retried).not.toBe(failed)
    // A slow retry remains shared even after another cooldown has elapsed.
    now += 60_000
    expect(hydrateShellPath(options)).toBe(retried)
    recovery.resolve({ ok: true, segments: ['/profile/bin'], failureReason: 'none' })
    expect(await retried).toEqual({
      ok: true,
      segments: ['/profile/bin'],
      failureReason: 'none'
    })
    now += 60_000
    expect(hydrateShellPath(options)).toBe(retried)
    expect(attempts).toBe(2)
  }
)

it('does not let an older failed probe expire a newer forced success', async () => {
  let now = 1000
  vi.spyOn(Date, 'now').mockImplementation(() => now)
  const old = Promise.withResolvers<HydrationResult>()
  const first = hydrateShellPath({ shellOverride: '/old-shell', spawner: () => old.promise })
  const latest = hydrateShellPath({
    force: true,
    shellOverride: '/new-shell',
    spawner: async () => ({ ok: true, segments: ['/new/bin'], failureReason: 'none' })
  })
  old.resolve({ ok: false, segments: [], failureReason: 'timeout' })
  await first
  await latest
  now += 60_000
  expect(hydrateShellPath()).toBe(latest)
})

it('bounds retries after unexpected probe rejection and still allows a forced refresh', async () => {
  let now = 1000
  vi.spyOn(Date, 'now').mockImplementation(() => now)
  const failed = hydrateShellPath({
    shellOverride: '/test-shell',
    spawner: async () => {
      throw new Error('probe rejected')
    }
  })
  await expect(failed).rejects.toThrow('probe rejected')
  expect(hydrateShellPath()).toBe(failed)
  now += 30_000
  const recovered = hydrateShellPath({
    shellOverride: '/test-shell',
    spawner: async () => ({ ok: true, segments: ['/profile/bin'], failureReason: 'none' })
  })
  await recovered
  const forced = hydrateShellPath({ force: true, shellOverride: null })
  expect(await forced).toEqual({ ok: false, segments: [], failureReason: 'no_shell' })
  expect(forced).not.toBe(recovered)
})
