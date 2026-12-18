// High-contrast enhanced mascot badge avatars for distinct bot roles; each entry is the single
// source of truth for both the bundled artwork tile and the bot's readable accent colors in dark
// and light themes.
import type { BotBadgeId } from '../bot-avatar'
import badgeArt from '../bot-badges/art.json'
import { isDarkBotAvatarColor } from './bot-avatar-color'

export type BotBadgeSpec = {
  id: BotBadgeId
  label: string
  /** Deep tinted tile gradient stops (top-left -> bottom-right). */
  tileFrom: string
  tileTo: string
  /** Primary vivid hue used for the subtle radial backdrop glow and inner border rim. */
  accent: string
  /** Bright highlight hue for soft specular sheen. */
  highlight: string
  /** Readable Bot name color on dark surfaces. */
  nameColorDark: string
  /** Readable Bot name color on light surfaces. */
  nameColorLight: string
}

export const BOT_AVATAR_BADGES: Readonly<Record<BotBadgeId, BotBadgeSpec>> = {
  'orca-dev': {
    id: 'orca-dev',
    label: 'Orca Dev',
    tileFrom: '#4c2882',
    tileTo: '#311a57',
    accent: '#d8b4fe',
    highlight: '#faf5ff',
    nameColorDark: '#d8b4fe',
    nameColorLight: '#9333ea'
  },
  'dev-lead': {
    id: 'dev-lead',
    label: 'Dev Lead',
    tileFrom: '#163a68',
    tileTo: '#0c2340',
    accent: '#60a5fa',
    highlight: '#dbeafe',
    nameColorDark: '#60a5fa',
    nameColorLight: '#1d4ed8'
  },
  delivery: {
    id: 'delivery',
    label: 'Delivery',
    tileFrom: '#59250a',
    tileTo: '#3b1806',
    accent: '#fb923c',
    highlight: '#ffedd5',
    nameColorDark: '#fb923c',
    nameColorLight: '#c2410c'
  },
  'qa-test': {
    id: 'qa-test',
    label: 'QA Test',
    tileFrom: '#0d4a2e',
    tileTo: '#072e1c',
    accent: '#4ade80',
    highlight: '#dcfce7',
    nameColorDark: '#4ade80',
    nameColorLight: '#15803d'
  }
}

const BADGE_ART: Readonly<Record<BotBadgeId, string>> = badgeArt

/** Builds a self-contained 128x128 SVG tile compositing the bundled WebP mascot on its color backdrop. */
export function renderBotBadgeSvg(id: BotBadgeId, customColor?: string | null): string {
  const spec = BOT_AVATAR_BADGES[id]
  const hasCustom = Boolean(customColor && /^#[0-9a-f]{6}$/i.test(customColor))
  const lightCustom = hasCustom && !isDarkBotAvatarColor(customColor!)
  const defs = hasCustom
    ? ''
    : `<defs><linearGradient id="bg-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${spec.tileFrom}"/><stop offset="100%" stop-color="${spec.tileTo}"/></linearGradient><radialGradient id="glow-${id}" cx="50%" cy="46%" r="54%"><stop offset="0%" stop-color="${spec.accent}" stop-opacity="0.34"/><stop offset="100%" stop-color="${spec.accent}" stop-opacity="0"/></radialGradient></defs>`
  const bg = hasCustom
    ? `<rect width="128" height="128" fill="${customColor}"/>`
    : `<rect width="128" height="128" fill="url(#bg-${id})"/><rect width="128" height="128" fill="url(#glow-${id})"/>`
  const mascot = `<image href="data:image/webp;base64,${BADGE_ART[id]}" x="2" y="2" width="124" height="124" preserveAspectRatio="xMidYMid meet"/>`
  const border = hasCustom
    ? `<rect x="2.5" y="2.5" width="123" height="123" rx="22" fill="none" stroke="${lightCustom ? '#000000' : '#ffffff'}" stroke-opacity="${lightCustom ? '0.14' : '0.24'}" stroke-width="3.5"/>`
    : `<rect x="2.5" y="2.5" width="123" height="123" rx="22" fill="none" stroke="${spec.accent}" stroke-opacity="0.48" stroke-width="3.5"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${defs}${bg}${mascot}${border}</svg>`
}

const badgeDataUrlCache = new Map<string, string>()

/** Cached data:image/svg+xml URL for rendering a badge avatar in <img> tiles. */
export function botBadgeDataUrl(id: BotBadgeId, customColor?: string | null): string {
  const key = `${id}|${customColor ?? ''}`
  const hit = badgeDataUrlCache.get(key)
  if (hit) {
    return hit
  }
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderBotBadgeSvg(id, customColor))}`
  badgeDataUrlCache.set(key, url)
  return url
}
