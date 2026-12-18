import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, expect, it } from 'vitest'
import { closeTestStores, createStore, testState } from '../persistence-test-harness'
import { lightweightAgentOfWorkspace } from '../../../shared/agent-session/lightweight-agents'
import { folderWorkspaceKey } from '../../../shared/workspace/identity/workspace-scope'
import { withoutBotListedFolderWorkspaces } from '../../../shared/sidebar-list/selection/visible-worktrees'

afterEach(async () => {
  await closeTestStores()
  rmSync(testState.dir, { recursive: true, force: true })
})

it('retains separate Agent ownership and directories after a durable reload without hiding project folders', async () => {
  testState.dir = mkdtempSync(join(tmpdir(), 'orca-lightweight-agent-'))
  const store = createStore()
  const group = store.createProjectGroup({
    name: 'Folders',
    parentPath: testState.dir,
    createdFrom: 'manual'
  })
  const regular = store.createFolderWorkspace({
    projectGroupId: group.id,
    folderPath: testState.dir
  })
  const codex = store.createFolderWorkspace({
    projectGroupId: group.id,
    folderPath: testState.dir,
    lightweightAgent: 'codex'
  })
  const cfuse = store.createFolderWorkspace({
    projectGroupId: group.id,
    folderPath: testState.dir,
    lightweightAgent: 'cfuse'
  })
  await store.updateSettingsAndFlush({
    lightweightAgentDirectories: { codex: testState.dir, cfuse: join(testState.dir, 'future') }
  })
  await closeTestStores()
  const restored = createStore()
  expect(restored.getSettings().lightweightAgentDirectories).toEqual({
    codex: testState.dir,
    cfuse: join(testState.dir, 'future')
  })
  expect(
    lightweightAgentOfWorkspace(folderWorkspaceKey(restored.getFolderWorkspace(codex.id)!.id))
  ).toBe('codex')
  expect(
    lightweightAgentOfWorkspace(folderWorkspaceKey(restored.getFolderWorkspace(cfuse.id)!.id))
  ).toBe('cfuse')
  expect(lightweightAgentOfWorkspace(regular.id)).toBeNull()
  expect(
    withoutBotListedFolderWorkspaces(restored.getFolderWorkspaces(), undefined).map(
      (folder) => folder.id
    )
  ).toEqual([regular.id])
  expect(restored.getFolderWorkspace(regular.id)?.folderPath).toBe(testState.dir)
})
