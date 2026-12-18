import type { MatterCollectionConfig, MatterEvidence } from './matter-collection-types'

const IDENTITY_ALIAS_PATTERN =
  /(?:花名|昵称|简称|英文名|别名|叫我|称呼(?:为)?)[：:是为\s]*([^\s，,。；;（()）「」『』"'、/]{1,20})/g
const IDENTITY_USER_ID_PATTERN = /(?:工号|员工号|staffId|userId)[：:\s]*([A-Za-z0-9_-]{2,32})/gi
const IDENTITY_IGNORED_TOKENS = new Set([
  '本人',
  '我',
  '自己',
  '工号',
  '员工号',
  '收集',
  '只收集',
  '姓名',
  '花名',
  '昵称',
  '群内称呼'
])

export type MatterIdentitySummary = {
  raw: string
  names: string[]
  userIds: string[]
}

export function extractMatterProfileUserId(profile: string | undefined): string | null {
  if (!profile) {
    return null
  }
  const trimmed = profile.trim()
  const separatorIndex = trimmed.indexOf(':')
  if (separatorIndex === -1) {
    return null
  }
  const userId = trimmed.slice(separatorIndex + 1).trim()
  return userId || null
}

export function extractMatterIdentityUserIds(
  profile: string | undefined,
  identity: string | undefined
): string[] {
  const found: string[] = []
  const seen = new Set<string>()
  const add = (candidate: string | null | undefined): void => {
    const cleaned = candidate?.trim()
    if (!cleaned || cleaned.length > 32) {
      return
    }
    const key = cleaned.toLocaleLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      found.push(cleaned)
    }
  }
  add(extractMatterProfileUserId(profile))
  if (identity) {
    for (const match of identity.matchAll(IDENTITY_USER_ID_PATTERN)) {
      add(match[1])
    }
  }
  return found
}

export function extractMatterIdentityNames(identity: string | undefined): string[] {
  if (!identity) {
    return []
  }
  const text = identity.trim()
  if (!text) {
    return []
  }
  const found: string[] = []
  const seen = new Set<string>()
  const add = (candidate: string | undefined): void => {
    const cleaned = candidate?.trim()
    if (
      !cleaned ||
      cleaned.length > 24 ||
      IDENTITY_IGNORED_TOKENS.has(cleaned) ||
      /^(?:WB)?\d{3,}$/i.test(cleaned)
    ) {
      return
    }
    const lowered = cleaned.toLocaleLowerCase()
    if (!seen.has(lowered)) {
      seen.add(lowered)
      found.push(cleaned)
    }
  }
  const leadingMatch = text.match(/^([^\s，,。；;（()）:：、/]{1,20})/)
  if (leadingMatch?.[1]) {
    add(leadingMatch[1])
  }
  const slashSegmentMatch = text.match(/^([^\s，,。；;（()）:：]{1,40})/)
  if (slashSegmentMatch?.[1] && /[、/]/.test(slashSegmentMatch[1])) {
    for (const part of slashSegmentMatch[1].split(/[、/]/)) {
      add(part)
    }
  }
  for (const match of text.matchAll(IDENTITY_ALIAS_PATTERN)) {
    add(match[1])
  }
  return found
}

export function buildMatterIdentitySummary(
  profile: string | undefined,
  identity: string | undefined
): MatterIdentitySummary {
  return {
    raw: identity?.trim() ?? '',
    names: extractMatterIdentityNames(identity),
    userIds: extractMatterIdentityUserIds(profile, identity)
  }
}

export function isMatterSourceFromMe(
  source: Pick<MatterEvidence, 'senderName' | 'senderUserId'>,
  config: Pick<MatterCollectionConfig, 'profile' | 'identity'> | null | undefined
): boolean {
  if (!config) {
    return false
  }
  const profileUserId = extractMatterProfileUserId(config.profile)
  const sourceUserId = source.senderUserId?.trim()
  if (sourceUserId && profileUserId) {
    return sourceUserId === profileUserId
  }
  const identityUserIds = extractMatterIdentityUserIds(config.profile, config.identity)
  if (sourceUserId && identityUserIds.some((id) => id === sourceUserId)) {
    return true
  }
  const sender = source.senderName.trim()
  if (!sender) {
    return false
  }
  if (identityUserIds.some((id) => id === sender)) {
    return true
  }
  const senderLower = sender.toLocaleLowerCase()
  return extractMatterIdentityNames(config.identity).some(
    (name) => name.toLocaleLowerCase() === senderLower
  )
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function matchesMatterIdentityToken(
  text: string,
  token: string,
  options: { requireWordBoundaryForAscii?: boolean } = {}
): boolean {
  const cleaned = token.trim()
  if (!cleaned || !text) {
    return false
  }
  const escaped = escapeRegExp(cleaned)
  if (options.requireWordBoundaryForAscii !== false && /^[A-Za-z0-9_.-]+$/.test(cleaned)) {
    return new RegExp(`(?<![A-Za-z0-9_])${escaped}(?![A-Za-z0-9_])`, 'i').test(text)
  }
  return text.toLocaleLowerCase().includes(cleaned.toLocaleLowerCase())
}

export function textMentionsCurrentUser(
  text: string,
  config: Pick<MatterCollectionConfig, 'profile' | 'identity'> | null | undefined
): boolean {
  if (!text || !config) {
    return false
  }
  const summary = buildMatterIdentitySummary(config.profile, config.identity)
  for (const name of summary.names) {
    if (matchesMatterIdentityToken(text, name)) {
      return true
    }
  }
  for (const userId of summary.userIds) {
    if (matchesMatterIdentityToken(text, userId)) {
      return true
    }
  }
  return false
}
