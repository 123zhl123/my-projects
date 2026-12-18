import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, unlinkSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { collectChangedFiles, computePassHash } from './check-changed-pass-cache.mjs'
import { readChangedCheckBaseVersion } from './check-changed.mjs'
import { collectAddedLineRanges, readBaseSourceBatch } from './check-changed-code-quality.mjs'

const temporaryRepos = []
afterEach(() => {
  for (const root of temporaryRepos.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

function fixture(nested) {
  const repo = mkdtempSync(path.join(tmpdir(), 'orca-check-scope-'))
  temporaryRepos.push(repo)
  const root = nested ? path.join(repo, 'nested app') : repo
  mkdirSync(path.join(root, 'src'), { recursive: true })
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' })
  git('init', '--quiet')
  git('config', 'user.name', 'Orca scope test')
  git('config', 'user.email', 'scope@example.invalid')
  git('config', 'commit.gpgSign', 'false')
  git('config', 'core.hooksPath', path.join(repo, 'empty-hooks'))
  writeFileSync(path.join(root, 'src', 'changed file.ts'), 'export const value = 1\n')
  writeFileSync(path.join(root, 'src', 'deleted.ts'), 'export const deleted = true\n')
  if (nested) {
    writeFileSync(path.join(repo, 'outside.txt'), 'outside\n')
  }
  git('add', '.')
  git('commit', '--quiet', '-m', 'fixture baseline')
  writeFileSync(path.join(root, 'src', 'changed file.ts'), 'export const value = 2\n')
  unlinkSync(path.join(root, 'src', 'deleted.ts'))
  writeFileSync(path.join(root, 'src', 'new file.ts'), 'export const added = true\n')
  if (nested) {
    writeFileSync(path.join(repo, 'outside.txt'), 'outside changed\n')
  }
  return { repo, root }
}

describe.each([false, true])('changed checks with nested project = %s', (nested) => {
  it('scopes tracked, deleted and untracked paths and both base readers to the project', () => {
    const { root } = fixture(nested)
    expect(collectChangedFiles(root, 'HEAD')).toEqual([
      'src/changed file.ts',
      'src/deleted.ts',
      'src/new file.ts'
    ])
    expect(readChangedCheckBaseVersion(root, 'HEAD', 'src/changed file.ts')).toBe(
      'export const value = 1\n'
    )
    expect(readBaseSourceBatch(root, 'HEAD', ['src/changed file.ts', 'src/new file.ts'])).toEqual([
      { file: 'src/changed file.ts', source: 'export const value = 1\n' }
    ])
    const { rangesByFile } = collectAddedLineRanges(root, 'HEAD')
    expect([...rangesByFile.keys()].sort()).toEqual(['src/changed file.ts', 'src/new file.ts'])
    expect(rangesByFile.get('src/changed file.ts')).toEqual([{ start: 1, end: 1 }])
  })
})

it('invalidates the nested project cache for its own edits, excluding sibling edits', () => {
  const { repo, root } = fixture(true)
  const before = computePassHash(root, 'HEAD')
  writeFileSync(path.join(repo, 'outside.txt'), 'another unrelated edit\n')
  expect(computePassHash(root, 'HEAD')).toBe(before)
  writeFileSync(path.join(root, 'src', 'changed file.ts'), 'export const value = 3\n')
  expect(computePassHash(root, 'HEAD')).not.toBe(before)
})
