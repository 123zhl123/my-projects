import type { TerminalThemeMap } from './types'

export const DEFAULT_TERMINAL_THEMES: TerminalThemeMap = {
  // Pairs with the Antigravity Obsidian app theme: its canvas, warm-gold cursor and muted ANSI hues.
  'Antigravity Obsidian': {
    background: '#0d0c10',
    foreground: '#ecebea',
    cursor: '#f2c65b',
    cursorAccent: '#0d0c10',
    selectionBackground: '#4a3f24',
    selectionForeground: '#fafaf9',
    black: '#18171b',
    red: '#e5736b',
    green: '#5fbf8a',
    yellow: '#e3a54b',
    blue: '#7aa2e8',
    magenta: '#c49ae6',
    cyan: '#6cc4c4',
    white: '#b7b5b2',
    brightBlack: '#6f6d72',
    brightRed: '#f08b84',
    brightGreen: '#7fd3a2',
    brightYellow: '#f2c65b',
    brightBlue: '#97b8f0',
    brightMagenta: '#d6b3f0',
    brightCyan: '#8fd8d8',
    brightWhite: '#fafaf9'
  },

  // Most colors come from Ghostty. Orca raises dark selection contrast because Ghostty's
  // original #3e4451 blends into Codex-style gray instruction blocks.
  'Ghostty Default Style Dark': {
    background: '#282c34',
    foreground: '#ffffff',
    cursor: '#ffffff',
    cursorAccent: '#282c34',
    selectionBackground: '#5a7898',
    selectionForeground: '#ffffff',
    black: '#1d1f21',
    red: '#cc6666',
    green: '#b5bd68',
    yellow: '#f0c674',
    blue: '#81a2be',
    magenta: '#b294bb',
    cyan: '#8abeb7',
    white: '#c5c8c6',
    brightBlack: '#666666',
    brightRed: '#d54e53',
    brightGreen: '#b9ca4a',
    brightYellow: '#e7c547',
    brightBlue: '#7aa6da',
    brightMagenta: '#c397d8',
    brightCyan: '#70c0b1',
    brightWhite: '#eaeaea'
  },

  'Builtin Tango Light': {
    background: '#ffffff',
    foreground: '#2e3434',
    cursor: '#2e3434',
    cursorAccent: '#ffffff',
    selectionBackground: '#accef7',
    selectionForeground: '#2e3434',
    black: '#2e3436',
    red: '#cc0000',
    green: '#4e9a06',
    // Why: Claude-style previews use ANSI accent colors for readable text,
    // so the light theme cannot keep Tango's near-white legacy values.
    yellow: '#8e7700',
    blue: '#3465a4',
    magenta: '#75507b',
    cyan: '#05727e',
    white: '#6a6a6a',
    brightBlack: '#555753',
    brightRed: '#ef2929',
    brightGreen: '#1b7a1b',
    brightYellow: '#6d5a00',
    brightBlue: '#204a87',
    brightMagenta: '#ad7fa8',
    brightCyan: '#034b50',
    brightWhite: '#3d3d3d'
  }
}
