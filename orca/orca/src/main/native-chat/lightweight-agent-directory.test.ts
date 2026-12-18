import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { expect, it } from 'vitest'
import { resolveLightweightAgentDirectory } from './lightweight-agent-directory'

it('falls back only for an absent default and refuses invalid explicit directories', async () => {
  const home = await mkdtemp(join(tmpdir(), 'orca-agent-directory-'))
  try {
    const missing = join(home, 'missing')
    const file = join(home, 'file')
    await writeFile(file, '')
    expect(await resolveLightweightAgentDirectory(null, { directory: missing, home })).toBe(home)
    expect(await resolveLightweightAgentDirectory(null, { directory: home, home: missing })).toBe(
      home
    )
    expect(await resolveLightweightAgentDirectory(home)).toBe(home)
    await expect(resolveLightweightAgentDirectory(missing)).rejects.toThrow('工作目录不存在')
    await expect(resolveLightweightAgentDirectory(file)).rejects.toThrow('工作目录不存在')
    await expect(resolveLightweightAgentDirectory('relative')).rejects.toThrow('工作目录不存在')
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})
