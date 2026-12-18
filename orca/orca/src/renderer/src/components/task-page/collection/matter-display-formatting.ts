import type {
  CollectedMatter,
  MatterEvidence
} from '../../../../../shared/work-items/matter-collection-types'

export * from './matter-evidence-formatting'

export const MATTER_SOURCE_BADGE_STYLE = {
  backgroundColor: 'color-mix(in srgb, hsl(210 75% 60%) 26%, var(--background))'
} as const

export type MatterSourceIdentity = {
  primary: string
  secondary: string | null
  isDirect: boolean
}

export type ParsedMatterContent = {
  listTitle: string
  headline: string | null
  body: string
}

export type ParsedMatterExcerpt = {
  body: string
  quoted: {
    sender: string | null
    text: string
    messageId?: string | null
  } | null
}

const STRUCTURED_LINE_PATTERN = /^(#{1,6}\s|[-*+]\s|\d+\.\s|>\s|```|\*\*[^*\n]+\*\*\s*[：:])/

export function stripMatterMarkdown(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[^\n]*\n?|```/g, ''))
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*+]\s+/gm, '')
    .replace(/\*\*\s*([^*\n]+?)\s*\*\*/g, '$1')
    .replace(/__\s*([^_\n]+?)\s*__/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

export function normalizeMatterMarkdown(text: string): string {
  const normalized = text.replace(/\r\n?/g, '\n').trim()
  if (!normalized) {
    return ''
  }
  const segments = normalized.split(/(```[\s\S]*?```|`[^`\n]+`)/g)
  return segments
    .map((segment, index) => {
      if (index % 2 === 1) {
        return segment
      }
      return segment.replace(/\*\*([^*\n]+?)\*\*/g, (match, inner: string) => {
        const trimmed = inner.trim()
        return trimmed ? `**${trimmed}**` : match
      })
    })
    .join('')
}

export function splitMatterContent(content: string): ParsedMatterContent {
  const normalized = content.replace(/\r\n?/g, '\n').trim()
  if (!normalized) {
    return { listTitle: '', headline: null, body: '' }
  }
  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
  const firstParagraph = paragraphs[0] ?? normalized
  const firstLine = firstParagraph.split('\n')[0]?.trim() ?? firstParagraph
  const listTitle = stripMatterMarkdown(firstParagraph) || stripMatterMarkdown(normalized)
  if (
    paragraphs.length > 1 &&
    !firstParagraph.includes('\n') &&
    firstParagraph.length <= 160 &&
    !STRUCTURED_LINE_PATTERN.test(firstLine)
  ) {
    return {
      listTitle,
      headline: stripMatterMarkdown(firstParagraph),
      body: normalizeMatterMarkdown(paragraphs.slice(1).join('\n\n'))
    }
  }
  return {
    listTitle,
    headline: null,
    body: normalizeMatterMarkdown(normalized)
  }
}

function comparableTitleText(text: string): string {
  return stripMatterMarkdown(text)
    .replace(/[。！？!?.，,；;:：\s]+$/g, '')
    .trim()
}

export function resolveMatterTitle(item: Pick<CollectedMatter, 'title' | 'content'>): string {
  const explicit = item.title ? stripMatterMarkdown(item.title) : ''
  if (explicit) {
    return explicit
  }
  return splitMatterContent(item.content).listTitle
}

export function resolveMatterDetailParts(
  item: Pick<CollectedMatter, 'title' | 'content'>
): ParsedMatterContent {
  const explicit = item.title ? stripMatterMarkdown(item.title) : ''
  if (!explicit) {
    return splitMatterContent(item.content)
  }
  const normalized = item.content.replace(/\r\n?/g, '\n').trim()
  if (!normalized) {
    return { listTitle: explicit, headline: explicit, body: '' }
  }
  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
  const firstParagraph = paragraphs[0] ?? ''
  const dedupedBody =
    paragraphs.length > 1 &&
    !firstParagraph.includes('\n') &&
    comparableTitleText(firstParagraph) === comparableTitleText(explicit)
      ? paragraphs.slice(1).join('\n\n')
      : normalized
  return {
    listTitle: explicit,
    headline: explicit,
    body: normalizeMatterMarkdown(dedupedBody)
  }
}

export function formatMatterSourceIdentity(
  conversationName: string | undefined,
  senderName: string | undefined
): MatterSourceIdentity {
  const conversation = (conversationName ?? '').trim()
  const sender = (senderName ?? '').trim()
  if (!conversation && !sender) {
    return { primary: '未知来源', secondary: null, isDirect: true }
  }
  if (!conversation || !sender) {
    return { primary: conversation || sender, secondary: null, isDirect: true }
  }
  if (conversation.toLocaleLowerCase() === sender.toLocaleLowerCase()) {
    return { primary: conversation, secondary: null, isDirect: true }
  }
  return { primary: conversation, secondary: sender, isDirect: false }
}

export function summarizeMatterSources(sources: readonly MatterEvidence[]): {
  conversationLabel: string
  participantLabel: string | null
  isDirect: boolean
  conversationCount: number
} {
  if (sources.length === 0) {
    return {
      conversationLabel: '未知来源',
      participantLabel: null,
      isDirect: true,
      conversationCount: 0
    }
  }
  const first = sources[0]
  const conversations = Array.from(
    new Set(sources.map((source) => source.conversationName.trim()).filter(Boolean))
  )
  const senders = Array.from(
    new Set(sources.map((source) => source.senderName.trim()).filter(Boolean))
  )
  const firstIdentity = formatMatterSourceIdentity(first.conversationName, first.senderName)
  const conversationLabel =
    conversations.length > 1
      ? `${conversations[0]} 等 ${conversations.length} 个会话`
      : firstIdentity.primary
  const hasMatchingDirectSender =
    conversations.length === 1 &&
    senders.some((name) => name.toLocaleLowerCase() === conversations[0].toLocaleLowerCase())
  if (hasMatchingDirectSender) {
    return {
      conversationLabel,
      participantLabel: null,
      isDirect: true,
      conversationCount: 1
    }
  }
  const distinctSenders = senders.filter(
    (name) => name.toLocaleLowerCase() !== conversationLabel.toLocaleLowerCase()
  )
  const participantLabel =
    distinctSenders.length === 0
      ? null
      : distinctSenders.length === 1
        ? distinctSenders[0]
        : `${distinctSenders[0]} 等 ${distinctSenders.length} 人`
  return {
    conversationLabel,
    participantLabel,
    isDirect: conversations.length <= 1 && firstIdentity.isDirect && distinctSenders.length === 0,
    conversationCount: conversations.length
  }
}

export function parseMatterExcerpt(excerpt: string): ParsedMatterExcerpt {
  const normalized = excerpt.replace(/\r\n?/g, '\n').trim()
  const marker = '\n引用消息：'
  const markerIndex = normalized.indexOf(marker)
  if (markerIndex === -1) {
    return { body: normalized, quoted: null }
  }
  const body = normalized.slice(0, markerIndex).trim()
  const rawQuote = normalized.slice(markerIndex + marker.length).trim()
  if (!rawQuote) {
    return { body, quoted: null }
  }
  if (rawQuote.startsWith('{') && rawQuote.endsWith('}')) {
    try {
      const parsed = JSON.parse(rawQuote) as Record<string, unknown>
      const quoteText = [parsed.content, parsed.text, parsed.body].find(
        (value): value is string => typeof value === 'string' && value.trim().length > 0
      )
      const quoteSender = [parsed.senderName, parsed.sender, parsed.senderNick].find(
        (value): value is string => typeof value === 'string' && value.trim().length > 0
      )
      const quoteMessageId = [parsed.openMessageId, parsed.messageId, parsed.message_id].find(
        (value): value is string => typeof value === 'string' && value.trim().length > 0
      )
      if (quoteText) {
        return {
          body,
          quoted: {
            sender: quoteSender?.trim() ?? null,
            text: quoteText.trim(),
            ...(quoteMessageId ? { messageId: quoteMessageId.trim() } : {})
          }
        }
      }
    } catch {
      // Fall back to the raw quoted text when the payload is not JSON.
    }
  }
  return { body, quoted: { sender: null, text: rawQuote } }
}

export function formatMatterCompactTime(timestamp: number, now = Date.now()): string {
  const date = new Date(timestamp)
  const reference = new Date(now)
  const startOfToday = new Date(
    reference.getFullYear(),
    reference.getMonth(),
    reference.getDate()
  ).getTime()
  const startOfTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const diffDays = Math.round((startOfToday - startOfTarget) / 86_400_000)
  const timePart = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  if (diffDays === 0) {
    return timePart
  }
  if (diffDays === 1) {
    return '昨天'
  }
  if (date.getFullYear() === reference.getFullYear()) {
    return `${date.getMonth() + 1}/${date.getDate()}`
  }
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`
}

export function formatMatterDetailTime(timestamp: number, now = Date.now()): string {
  const date = new Date(timestamp)
  const reference = new Date(now)
  const startOfToday = new Date(
    reference.getFullYear(),
    reference.getMonth(),
    reference.getDate()
  ).getTime()
  const startOfTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const diffDays = Math.round((startOfToday - startOfTarget) / 86_400_000)
  const timePart = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  if (diffDays === 0) {
    return `今天 ${timePart}`
  }
  if (diffDays === 1) {
    return `昨天 ${timePart}`
  }
  if (date.getFullYear() === reference.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日 ${timePart}`
  }
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()} ${timePart}`
}

export function formatMatterClock(timestamp: number): string {
  const date = new Date(timestamp)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

export function matterAvatarInitial(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) {
    return '?'
  }
  return Array.from(trimmed)[0]?.toUpperCase() ?? '?'
}
