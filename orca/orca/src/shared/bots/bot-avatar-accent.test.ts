import { describe, expect, it } from 'vitest'
import {
  BOT_BADGE_IDS,
  BOT_MASCOT_IDS,
  badgeAvatar,
  isSettableBotAvatar,
  mascotAvatar,
  parseBotAvatar
} from '../bot-avatar'
import { deriveReadableAccentPair, resolveBotAvatarAccent } from './bot-avatar-accent'
import { BOT_AVATAR_BADGES, botBadgeDataUrl, renderBotBadgeSvg } from './bot-avatar-badges'

function relativeLuminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((index) => {
    const c = Number.parseInt(hex.slice(index, index + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

describe('badge bot avatars', () => {
  it('round-trips every badge id and embeds bundled WebP mascot art', () => {
    for (const id of BOT_BADGE_IDS) {
      const avatar = badgeAvatar(id)
      expect(parseBotAvatar(avatar)).toEqual({ kind: 'badge', id })
      expect(isSettableBotAvatar(avatar)).toBe(true)
      const svg = renderBotBadgeSvg(id)
      expect(svg).toContain('viewBox="0 0 128 128"')
      expect(svg).toContain('data:image/webp;base64,')
      expect(svg).toContain(BOT_AVATAR_BADGES[id].accent)
      expect(botBadgeDataUrl(id)).toMatch(/^data:image\/svg\+xml;charset=utf-8,/)
    }
    expect(parseBotAvatar('badge:unknown-role')).toBeNull()
    expect(isSettableBotAvatar('badge:unknown-role')).toBe(false)
  })
})

describe('resolveBotAvatarAccent', () => {
  it('matches the approved 4-bot swapped palette and preserves AA contrast in dark and light themes', () => {
    expect(resolveBotAvatarAccent({ avatar: 'badge:orca-dev' })).toEqual({
      dark: '#d8b4fe',
      light: '#9333ea'
    })
    expect(resolveBotAvatarAccent({ avatar: 'badge:dev-lead' })).toEqual({
      dark: '#60a5fa',
      light: '#1d4ed8'
    })
    expect(resolveBotAvatarAccent({ avatar: 'badge:delivery' })).toEqual({
      dark: '#fb923c',
      light: '#c2410c'
    })
    expect(resolveBotAvatarAccent({ avatar: 'badge:qa-test' })).toEqual({
      dark: '#4ade80',
      light: '#15803d'
    })

    for (const id of BOT_BADGE_IDS) {
      const accent = resolveBotAvatarAccent({ avatar: badgeAvatar(id) })
      expect(accent).not.toBeNull()
      expect(contrastRatio(accent!.dark, '#161618')).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(accent!.light, '#ffffff')).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(accent!.dark, '#404040')).toBeGreaterThanOrEqual(3.5)
      expect(contrastRatio(accent!.light, '#dddddd')).toBeGreaterThanOrEqual(3.5)
    }
  })

  it('resolves readable accent pairs for all mascots and chromatic custom colors', () => {
    for (const id of BOT_MASCOT_IDS) {
      const accent = resolveBotAvatarAccent({ avatar: mascotAvatar(id) })
      expect(accent).not.toBeNull()
      expect(contrastRatio(accent!.dark, '#404040')).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(accent!.light, '#dddddd')).toBeGreaterThanOrEqual(4.5)
    }

    const custom = resolveBotAvatarAccent({ avatar: 'mascot:B1', avatarColor: '#f4c4cf' })
    expect(custom).toEqual(deriveReadableAccentPair('#f4c4cf'))
    expect(contrastRatio(custom!.dark, '#404040')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(custom!.light, '#dddddd')).toBeGreaterThanOrEqual(4.5)

    // Near-neutral tile colors fall back to the mascot's own hue rather than invisible ink/white text.
    expect(resolveBotAvatarAccent({ avatar: 'mascot:M1', avatarColor: '#1f2126' })).toEqual(
      resolveBotAvatarAccent({ avatar: 'mascot:M1' })
    )
    expect(resolveBotAvatarAccent({ avatar: null })).toBeNull()
  })
})
