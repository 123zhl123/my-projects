import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { bundledSkillNudgeEntries } from '../../../shared/skills/bundled/bundled-skill-summary'
import { installBundledSkills, previewBundledSkillInstall } from './bundled-skill-installation'

const homes: string[] = []

afterEach(async () => {
  await Promise.all(homes.splice(0).map((home) => rm(home, { recursive: true, force: true })))
})

it('keeps the existing development workflow out of freshness checks and forced CLI skill installs', async () => {
  const home = await mkdtemp(join(tmpdir(), 'workbench-cli-namespace-'))
  homes.push(home)
  const custom = join(home, '.agents', 'skills', 'develop-evobase')
  const customText =
    '---\nname: develop-evobase\ndescription: EvoBase development workflow\n---\nUser workflow\n'
  await mkdir(join(custom, 'references'), { recursive: true })
  await writeFile(join(custom, 'SKILL.md'), customText)
  await writeFile(join(custom, 'references', 'workflow.md'), 'User instructions\n')
  const input = {
    destination: { scope: 'global' as const, homeDirectory: home },
    agents: ['codex' as const],
    stateDirectory: join(home, 'skill-installs')
  }

  const freshness = await previewBundledSkillInstall({ ...input, installedOnly: true })
  expect(freshness.skills).toEqual([])
  expect(bundledSkillNudgeEntries(freshness)).toEqual([])

  const installInput = { ...input, names: ['develop-evobase-cli'], force: 'all' as const }
  const plan = await previewBundledSkillInstall(installInput)
  expect(plan.skills.map((skill) => skill.name)).toEqual(['orca-cli'])
  expect(plan.skills.flatMap((skill) => skill.ops.map((op) => op.path))).toEqual([
    join(home, '.agents', 'skills', 'orca-cli')
  ])
  await installBundledSkills(installInput, plan.planDigest)
  expect(await readFile(join(custom, 'SKILL.md'), 'utf8')).toBe(customText)
  expect(await readFile(join(custom, 'references', 'workflow.md'), 'utf8')).toBe(
    'User instructions\n'
  )
  expect(await readFile(join(home, '.agents', 'skills', 'orca-cli', 'SKILL.md'), 'utf8')).toContain(
    '\nname: orca-cli\n'
  )
})
