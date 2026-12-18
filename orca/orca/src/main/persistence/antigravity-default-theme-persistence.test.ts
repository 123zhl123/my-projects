import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  ANTIGRAVITY_OBSIDIAN_APP_THEME,
  ANTIGRAVITY_OBSIDIAN_TERMINAL_THEME
} from '../../shared/settings/antigravity-default-theme'
import { closeTestStores, createStore, testState, writeDataFile } from './persistence-test-harness'

vi.mock('electron', () => ({
  app: { getPath: () => testState.dir },
  safeStorage: { isEncryptionAvailable: () => false }
}))

describe('antigravity default theme persistence', () => {
  beforeEach(() => {
    testState.dir = mkdtempSync(join(tmpdir(), 'orca-antigravity-theme-'))
  })

  afterEach(async () => {
    await closeTestStores()
    rmSync(testState.dir, { recursive: true, force: true })
  })

  const legacyProfile = (settings?: Record<string, unknown>) => ({
    schemaVersion: 1,
    repos: [],
    worktreeMeta: {},
    ...(settings ? { settings } : {}),
    ui: {},
    githubCache: { pr: {}, issue: {} },
    workspaceSession: {}
  })

  it('defaults fresh and settings-less profiles to dark Antigravity and keeps later opt-outs', async () => {
    const fresh = createStore()
    expect(fresh.getSettings()).toMatchObject({
      theme: 'dark',
      pluginAppThemeDark: ANTIGRAVITY_OBSIDIAN_APP_THEME,
      terminalThemeDark: ANTIGRAVITY_OBSIDIAN_TERMINAL_THEME,
      antigravityThemeDefaultedOn: true
    })
    fresh.updateSettings({
      theme: 'light',
      pluginAppThemeDark: null,
      terminalThemeDark: 'Ghostty Default Style Dark'
    })
    await fresh.flushAsync()
    await closeTestStores()

    expect(createStore().getSettings()).toMatchObject({
      theme: 'light',
      pluginAppThemeDark: null,
      terminalThemeDark: 'Ghostty Default Style Dark',
      antigravityThemeDefaultedOn: true
    })
    await closeTestStores()

    writeDataFile(legacyProfile())
    expect(createStore().getSettings()).toMatchObject({
      theme: 'dark',
      pluginAppThemeDark: ANTIGRAVITY_OBSIDIAN_APP_THEME,
      terminalThemeDark: ANTIGRAVITY_OBSIDIAN_TERMINAL_THEME
    })
  })

  it('migrates untouched legacy defaults once without overriding explicit or match-terminal choices', async () => {
    writeDataFile(
      legacyProfile({
        theme: 'system',
        pluginAppThemeDark: null,
        terminalThemeDark: 'Ghostty Default Style Dark'
      })
    )
    const migrated = createStore()
    expect(migrated.getSettings()).toMatchObject({
      theme: 'dark',
      pluginAppThemeDark: ANTIGRAVITY_OBSIDIAN_APP_THEME,
      terminalThemeDark: ANTIGRAVITY_OBSIDIAN_TERMINAL_THEME,
      antigravityThemeDefaultedOn: true
    })
    migrated.updateSettings({ theme: 'system', pluginAppThemeDark: null })
    await migrated.flushAsync()
    await closeTestStores()

    expect(createStore().getSettings()).toMatchObject({
      theme: 'system',
      pluginAppThemeDark: null,
      antigravityThemeDefaultedOn: true
    })
    await closeTestStores()

    writeDataFile(
      legacyProfile({
        theme: 'dark',
        leftSidebarAppearanceMode: 'match-terminal',
        pluginAppThemeDark: null
      })
    )
    expect(createStore().getSettings().pluginAppThemeDark).toBe('match-terminal')
  })
})
