import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import type * as os from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { resolveCommandOnLocalPath } from '../ipc/command-path/command-path-resolver'
import { patchPackagedProcessPath } from './configure-process'

const fixture = vi.hoisted(() => ({ home: '' }))
vi.mock('electron', () => ({ app: { isPackaged: true } }))
vi.mock('node:os', async (actual) => ({
  ...(await actual<typeof os>()),
  homedir: () => fixture.home
}))

afterEach(() => {
  vi.unstubAllEnvs()
  if (fixture.home) {
    rmSync(fixture.home, { recursive: true, force: true })
    fixture.home = ''
  }
})

it.skipIf(process.platform === 'win32')(
  'finds a symlinked npm-global CLI on GUI startup without reordering inherited commands',
  async () => {
    fixture.home = mkdtempSync(join(tmpdir(), 'orca-packaged-path-'))
    const npmBin = join(fixture.home, '.npm-global/bin')
    const inheritedBin = join(fixture.home, 'existing-bin')
    mkdirSync(npmBin, { recursive: true })
    mkdirSync(inheritedBin)
    const target = join(fixture.home, 'dws.js')
    writeFileSync(target, '#!/usr/bin/env node\n')
    chmodSync(target, 0o755)
    const dws = join(npmBin, 'dws')
    symlinkSync('../../dws.js', dws)
    vi.stubEnv('PATH', [inheritedBin, '/usr/bin', '/bin'].join(delimiter))

    patchPackagedProcessPath()
    patchPackagedProcessPath()
    expect(await resolveCommandOnLocalPath('dws')).toBe(dws)
    expect(process.env.PATH!.split(delimiter).filter((entry) => entry === npmBin)).toEqual([npmBin])
    const inheritedDws = join(inheritedBin, 'dws')
    writeFileSync(inheritedDws, '#!/bin/sh\n')
    chmodSync(inheritedDws, 0o755)
    expect(await resolveCommandOnLocalPath('dws')).toBe(inheritedDws)
  }
)
