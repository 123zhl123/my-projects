import type {
  CollectedMatter,
  MatterCollectionConfig
} from '../../../../../shared/work-items/matter-collection-types'
import { extractMatterIdentityNames } from './matter-evidence-formatting'
import { parseMatterExcerpt } from './matter-display-formatting'

const PERSON_STOPWORDS = new Set([
  '本人',
  '自己',
  '对方',
  '同事',
  '同学',
  '主管',
  '老板',
  '领导',
  '业务',
  '业务方',
  '研发',
  '团队',
  '用户',
  '大家',
  '管理员',
  '助手',
  '机器人',
  '系统',
  '客服',
  '平台',
  '服务',
  '接口',
  '任务',
  '事项',
  '群聊',
  '私聊',
  '群主',
  '未知来源',
  'bot',
  'agent',
  'admin',
  'user',
  'team',
  'system'
])

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function isUsablePersonName(candidate: string): boolean {
  const trimmed = candidate.trim()
  if (trimmed.length < 2 || trimmed.length > 20) {
    return false
  }
  if (/^[\d\s\-_./:：()（）]+$/.test(trimmed)) {
    return false
  }
  return !PERSON_STOPWORDS.has(trimmed.toLocaleLowerCase())
}

export function collectMatterPersonNames(
  item: Pick<CollectedMatter, 'people' | 'sources'>,
  config?: Pick<MatterCollectionConfig, 'identity' | 'sources'> | null,
  extraPeople?: readonly string[]
): string[] {
  const seen = new Set<string>()
  const names: string[] = []
  const add = (candidate: string | null | undefined): void => {
    if (!candidate) {
      return
    }
    const trimmed = candidate.trim()
    if (!isUsablePersonName(trimmed)) {
      return
    }
    const key = trimmed.toLocaleLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      names.push(trimmed)
    }
  }

  for (const name of item.people ?? []) {
    add(name)
  }
  for (const name of extraPeople ?? []) {
    add(name)
  }
  for (const source of item.sources) {
    add(source.senderName)
    const quoted = parseMatterExcerpt(source.excerpt).quoted
    if (quoted?.sender) {
      add(quoted.sender)
    }
  }
  for (const source of config?.sources ?? []) {
    if (source.kind === 'direct') {
      add(source.name)
    }
  }
  for (const name of extractMatterIdentityNames(config?.identity)) {
    add(name)
  }
  return names.sort((left, right) => right.length - left.length || left.localeCompare(right))
}

export function buildPersonNameMatcher(names: readonly string[]): RegExp | null {
  const valid = names.filter(isUsablePersonName)
  if (valid.length === 0) {
    return null
  }
  const ordered = [...valid].sort((left, right) => right.length - left.length)
  const parts = ordered.map((name) => {
    const escaped = escapeRegExp(name)
    return /^[A-Za-z0-9_.\s-]+$/.test(name)
      ? `(?<![A-Za-z0-9_])${escaped}(?![A-Za-z0-9_])`
      : escaped
  })
  return new RegExp(`(${parts.join('|')})`, 'g')
}

export function splitTextByPersonNames(
  text: string,
  names: readonly string[]
): { text: string; isPerson: boolean }[] {
  const matcher = buildPersonNameMatcher(names)
  if (!matcher || !text) {
    return text ? [{ text, isPerson: false }] : []
  }
  const segments: { text: string; isPerson: boolean }[] = []
  let cursor = 0
  for (const match of text.matchAll(matcher)) {
    const index = match.index ?? 0
    if (index > cursor) {
      segments.push({ text: text.slice(cursor, index), isPerson: false })
    }
    segments.push({ text: match[0], isPerson: true })
    cursor = index + match[0].length
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), isPerson: false })
  }
  return segments
}
