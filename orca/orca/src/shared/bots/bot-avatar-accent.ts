// Resolves a bot's readable accent colors (dark & light themes) directly from its avatar so UI labels
// such as Session Hub Bot names match the Bot's avatar color while staying crisp and legible.
import { parseBotAvatar, type BotMascotId } from '../bot-avatar'
import type { Bot } from '../bot-types'
import { BOT_AVATAR_BADGES } from './bot-avatar-badges'
import { DEFAULT_BOT_AVATAR_COLOR } from './bot-avatar-color'

export type BotAvatarAccentPair = {
  dark: string
  light: string
}

/** Signature body hues for each bundled mascot when no chromatic tile color overrides it. */
export const BOT_MASCOT_ACCENT_COLORS: Readonly<Record<BotMascotId, BotAvatarAccentPair>> = {
  A1: { dark: '#7cc4fa', light: '#1d4ed8' },
  B1: { dark: '#5eead4', light: '#115e59' },
  D1: { dark: '#f6d88c', light: '#78350f' },
  E1: { dark: '#e2a885', light: '#9a3412' },
  F1: { dark: '#4fd1c5', light: '#115e59' },
  G1: { dark: '#fca5a5', light: '#be123c' },
  H1: { dark: '#93c5fd', light: '#1e40af' },
  H2: { dark: '#d6d3d1', light: '#57534e' },
  I1: { dark: '#fcd34d', light: '#713f12' },
  J1: { dark: '#fb923c', light: '#9a3412' },
  K2: { dark: '#facc15', light: '#713f12' },
  L2: { dark: '#fdba74', light: '#92400e' },
  M1: { dark: '#f0abcc', light: '#9d174d' },
  N1: { dark: '#67e8f9', light: '#155e75' },
  O1: { dark: '#fd9858', light: '#9a3412' },
  P3: { dark: '#e7b08e', light: '#9a3412' },
  Q1: { dark: '#6ee7b7', light: '#065f46' },
  R3: { dark: '#d8b4fe', light: '#7e22ce' },
  S2: { dark: '#93c5fd', light: '#1e3a8a' },
  T1: { dark: '#cbd5e1', light: '#334155' }
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i
// Reference surfaces matching the Session Hub modal's selected row backgrounds in dark & light themes.
const DARK_SURFACE_LUMINANCE = relativeLuminance(0x40, 0x40, 0x40)
const LIGHT_SURFACE_LUMINANCE = relativeLuminance(0xdd, 0xdd, 0xdd)
const MIN_TEXT_CONTRAST = 4.6

function parseHexRgb(hex: string): [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16)
  ]
}

function toHexByte(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, '0')
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`
}

function srgbChannel(byte: number): number {
  const c = byte / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function relativeLuminance(r: number, g: number, b: number): number {
  return 0.2126 * srgbChannel(r) + 0.7152 * srgbChannel(g) + 0.0722 * srgbChannel(b)
}

function contrastRatio(l1: number, l2: number): number {
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) {
    return [0, 0, l]
  }
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0)
  } else if (max === gn) {
    h = (bn - rn) / d + 2
  } else {
    h = (rn - gn) / d + 4
  }
  return [h * 60, s, l]
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  let r = 0
  let g = 0
  let b = 0
  if (h < 60) {
    ;[r, g, b] = [c, x, 0]
  } else if (h < 120) {
    ;[r, g, b] = [x, c, 0]
  } else if (h < 180) {
    ;[r, g, b] = [0, c, x]
  } else if (h < 240) {
    ;[r, g, b] = [0, x, c]
  } else if (h < 300) {
    ;[r, g, b] = [x, 0, c]
  } else {
    ;[r, g, b] = [c, 0, x]
  }
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255]
}

function isChromaticHex(hex: string): boolean {
  const [r, g, b] = parseHexRgb(hex)
  const [, s, l] = rgbToHsl(r, g, b)
  return s >= 0.14 && l > 0.08 && l < 0.96
}

/** Derives dark- and light-surface readable text colors preserving the hue of `hex`. */
export function deriveReadableAccentPair(hex: string): BotAvatarAccentPair {
  const [r, g, b] = parseHexRgb(hex)
  const [h, s] = rgbToHsl(r, g, b)
  const chromatic = s >= 0.12
  const darkSat = chromatic ? Math.max(s, 0.72) : s
  const lightSat = chromatic ? Math.max(s, 0.65) : s

  let darkL = 0.7
  let darkRgb = hslToRgb(h, darkSat, darkL)
  while (
    darkL < 0.92 &&
    contrastRatio(relativeLuminance(...darkRgb), DARK_SURFACE_LUMINANCE) < MIN_TEXT_CONTRAST
  ) {
    darkL += 0.03
    darkRgb = hslToRgb(h, darkSat, darkL)
  }

  let lightL = 0.36
  let lightRgb = hslToRgb(h, lightSat, lightL)
  while (
    lightL > 0.14 &&
    contrastRatio(relativeLuminance(...lightRgb), LIGHT_SURFACE_LUMINANCE) < MIN_TEXT_CONTRAST
  ) {
    lightL -= 0.03
    lightRgb = hslToRgb(h, lightSat, lightL)
  }

  return {
    dark: rgbToHex(...darkRgb),
    light: rgbToHex(...lightRgb)
  }
}

/** Single-source-of-truth accent color for a bot's name, derived from its avatar and tile color. */
export function resolveBotAvatarAccent(
  bot: Pick<Bot, 'avatar' | 'avatarColor'>
): BotAvatarAccentPair | null {
  const parsed = parseBotAvatar(bot.avatar)
  const customColor =
    typeof bot.avatarColor === 'string' && HEX_COLOR.test(bot.avatarColor)
      ? bot.avatarColor.toLowerCase()
      : null

  if (parsed?.kind === 'badge') {
    if (customColor && isChromaticHex(customColor)) {
      return deriveReadableAccentPair(customColor)
    }
    const spec = BOT_AVATAR_BADGES[parsed.id]
    return { dark: spec.nameColorDark, light: spec.nameColorLight }
  }

  if (parsed?.kind === 'mascot') {
    if (customColor && customColor !== DEFAULT_BOT_AVATAR_COLOR && isChromaticHex(customColor)) {
      return deriveReadableAccentPair(customColor)
    }
    return BOT_MASCOT_ACCENT_COLORS[parsed.id]
  }

  if (customColor && isChromaticHex(customColor)) {
    return deriveReadableAccentPair(customColor)
  }

  return null
}
