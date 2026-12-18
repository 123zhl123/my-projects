import { describe, expect, it } from 'vitest'
import { migrateAntigravityDefaultTheme } from './antigravity-default-theme'

describe('migrateAntigravityDefaultTheme', () => {
  it('moves untouched defaults once and keeps explicit choices', () => {
    expect(
      migrateAntigravityDefaultTheme({
        theme: 'system',
        pluginAppThemeDark: null,
        terminalThemeDark: 'Ghostty Default Style Dark'
      })
    ).toEqual({
      theme: 'dark',
      pluginAppThemeDark: 'plugin:stablyai.orca-antigravity-theme/antigravity-obsidian',
      terminalThemeDark: 'Antigravity Obsidian',
      antigravityThemeDefaultedOn: true
    })
    expect(
      migrateAntigravityDefaultTheme({
        theme: 'light',
        pluginAppThemeDark: 'plugin:stablyai.orca-github-vscode-theme/github-dark-default',
        terminalThemeDark: 'Dracula'
      })
    ).toEqual({ antigravityThemeDefaultedOn: true })
    expect(
      migrateAntigravityDefaultTheme({
        theme: 'dark',
        pluginAppThemeDark: 'match-terminal',
        terminalThemeDark: 'Ghostty Default Style Dark'
      })
    ).toEqual({
      terminalThemeDark: 'Antigravity Obsidian',
      antigravityThemeDefaultedOn: true
    })
    expect(
      migrateAntigravityDefaultTheme({
        theme: 'dark',
        pluginAppTheme: 'plugin:stablyai.orca-github-vscode-theme/github-dark-default',
        pluginAppThemeDark: null,
        terminalThemeDark: 'Dracula'
      })
    ).toEqual({ antigravityThemeDefaultedOn: true })
    expect(
      migrateAntigravityDefaultTheme({
        theme: 'system',
        pluginAppThemeDark: null,
        terminalThemeDark: 'Ghostty Default Style Dark',
        antigravityThemeDefaultedOn: true
      })
    ).toEqual({ antigravityThemeDefaultedOn: true })
  })
})
