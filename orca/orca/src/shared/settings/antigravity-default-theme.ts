import type { GlobalSettings } from './global-settings-types'

/** The bundled 反重力 · 黑曜 app theme (resources/plugins/launch/stablyai.orca-antigravity-theme). */
export const ANTIGRAVITY_OBSIDIAN_APP_THEME =
  'plugin:stablyai.orca-antigravity-theme/antigravity-obsidian' as const

/** Built-in terminal palette matching the Antigravity Obsidian app theme. */
export const ANTIGRAVITY_OBSIDIAN_TERMINAL_THEME = 'Antigravity Obsidian'

const PREVIOUS_DEFAULT_TERMINAL_THEME_DARK = 'Ghostty Default Style Dark'

type AntigravityDefaultThemeSettings = Pick<
  GlobalSettings,
  'theme' | 'pluginAppThemeDark' | 'terminalThemeDark' | 'antigravityThemeDefaultedOn'
>

type AntigravityDefaultThemeStoredInput = Partial<
  Record<keyof AntigravityDefaultThemeSettings | 'pluginAppTheme', unknown>
>

/** One-shot move of stored profiles onto the dark Antigravity default; values the user changed
 *  away from the previous defaults stay, and the guard keeps later choices from being undone. */
export function migrateAntigravityDefaultTheme(
  stored: AntigravityDefaultThemeStoredInput | undefined
): Partial<AntigravityDefaultThemeSettings> {
  if (!stored || stored.antigravityThemeDefaultedOn === true) {
    return { antigravityThemeDefaultedOn: true }
  }
  return {
    ...(stored.theme === undefined || stored.theme === 'system' ? { theme: 'dark' } : {}),
    ...(stored.pluginAppThemeDark == null && stored.pluginAppTheme == null
      ? { pluginAppThemeDark: ANTIGRAVITY_OBSIDIAN_APP_THEME }
      : {}),
    ...(stored.terminalThemeDark === undefined ||
    stored.terminalThemeDark === '' ||
    stored.terminalThemeDark === PREVIOUS_DEFAULT_TERMINAL_THEME_DARK
      ? { terminalThemeDark: ANTIGRAVITY_OBSIDIAN_TERMINAL_THEME }
      : {}),
    antigravityThemeDefaultedOn: true
  }
}
