import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import {
  _resetHydrateShellPathCache,
  hydrateShellPath,
  type HydrationResult
} from '../startup/shell-environment/hydrate-shell-path'
import { readCollectionDws, resolveMatterDwsCommand } from './matter-collection-dws'
import { subscribeMatterMentions } from './matter-collection-subscription'

let dir: string | undefined
afterEach(() => {
  vi.unstubAllEnvs()
  _resetHydrateShellPathCache()
  if (dir) {
    rmSync(dir, { recursive: true, force: true })
    dir = undefined
  }
})

function executable(name: string, script: string): string {
  const file = join(dir!, name)
  writeFileSync(file, `#!/bin/sh\n${script}\n`)
  chmodSync(file, 0o755)
  return file
}

it.skipIf(process.platform === 'win32')(
  'waits for startup hydration before concurrent DWS lookups and preserves shell ordering',
  async () => {
    dir = mkdtempSync(join(tmpdir(), 'orca-matter-path-'))
    const dws = executable('dws', 'printf \'{"success":true,"result":{"messages":[]}}\'')
    const seeded = join(dir, 'seeded')
    mkdirSync(seeded)
    vi.stubEnv('PATH', seeded)
    const pending = Promise.withResolvers<HydrationResult>()
    const startup = hydrateShellPath({
      shellOverride: '/test-shell',
      spawner: () => pending.promise
    })
    const lookups = [resolveMatterDwsCommand(), resolveMatterDwsCommand()]
    pending.resolve({ ok: true, segments: [dir, '/bin'], failureReason: 'none' })
    await startup
    expect(await Promise.all(lookups)).toEqual([dws, dws])
    expect(process.env.PATH!.split(delimiter)).toEqual([dir, '/bin', seeded])
    expect(await readCollectionDws('', ['chat', 'messages'])).toEqual({ messages: [] })
  }
)

it.skipIf(process.platform === 'win32')(
  'discovers an arbitrary rc directory and uses the same antdws fallback for reads and mentions',
  async () => {
    dir = mkdtempSync(join(tmpdir(), 'orca-matter-shell-'))
    const antdws = executable(
      'antdws',
      'if [ "$3" = "event" ]; then\n' +
        "  printf '[event] ready\\n' >&2\n" +
        '  printf \'{"messageId":"mention"}\\n\'\n' +
        'else\n' +
        '  printf \'{"success":true,"result":{"messages":[]}}\'\n' +
        'fi'
    )
    const shell = executable('profile-shell', `export PATH='${dir}:/bin'\nexec /bin/sh -c "$2"`)
    vi.stubEnv('SHELL', shell)
    vi.stubEnv('PATH', '/usr/bin:/bin')
    expect(await resolveMatterDwsCommand()).toBe(antdws)
    expect(await readCollectionDws('corp', ['chat', 'messages'])).toEqual({ messages: [] })
    const messages: unknown[] = []
    const closed = Promise.withResolvers<void>()
    const stop = await subscribeMatterMentions(
      'corp',
      (message) => messages.push(message),
      () => {},
      () => closed.resolve()
    )
    try {
      await closed.promise
      expect(messages).toEqual([{ messageId: 'mention' }])
    } finally {
      stop()
    }
  }
)
