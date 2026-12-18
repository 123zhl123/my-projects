import type {
  MatterEvidence,
  MatterEvidenceAttachment,
  MatterFileRequest,
  MatterFileSource
} from '../../../../../shared/work-items/matter-collection-types'

export {
  extractMatterIdentityNames,
  extractMatterProfileUserId,
  isMatterSourceFromMe
} from './matter-evidence-identity'

export type MatterExcerptFileSegment = {
  kind: 'file'
  source: MatterFileSource
  resourceId: string
  fileName: string
  spaceId?: string
  url?: string
  mediaKind: 'file' | 'video' | 'audio'
}

export type MatterExcerptSegment =
  | { kind: 'text'; text: string }
  | { kind: 'image'; mediaId: string }
  | MatterExcerptFileSegment

const MATTER_DOWNLOAD_HINT_PATTERN =
  /[（(]?[ \t]*注意[：:][ \t]*如需下载(?:请)?使用[ \t]*(?:ant)?dws[ \t]+(?:chat[ \t]+message[ \t]+download-media|drive[ \t]+download)[ \t]*命令下载[。.]?[ \t]*[）)]?/gi
const MATTER_IMAGE_TAG_PATTERN = /\[图片(?:消息)?\]\(\s*mediaId\s*=\s*([^)\s]+)\s*\)/g
const MATTER_PAREN_ATTACHMENT_PATTERN = /\[(文件|视频|语音|音频)(?:消息)?\]\(\s*([^)\r\n]+)\s*\)/g
const MATTER_INLINE_FILE_PATTERN =
  /\[(文件|视频|语音|音频)(?:消息)?\][ \t]*((?:(?!\[(?:文件|图片|视频|语音|音频))[^\r\n])*?)(?:[（(][ \t]*)?(?:spaceId[ \t]*[:=][ \t]*([^\s)）[\]]+)[ \t]+)?(fileId|dentryUuid|mediaId)[ \t]*[:=][ \t]*([^\s)）[\]]+)(?:[ \t]+spaceId[ \t]*[:=][ \t]*([^\s)）[\]]+))?(?:[ \t]*[)）])?/gi

function defaultAttachmentName(mediaKind: 'file' | 'video' | 'audio'): string {
  return mediaKind === 'video' ? '视频消息' : mediaKind === 'audio' ? '语音消息' : '未命名文件'
}

function mediaKindFromLabel(label: string): 'file' | 'video' | 'audio' {
  return label === '视频' ? 'video' : label === '语音' || label === '音频' ? 'audio' : 'file'
}

function parseParenAttachmentSegment(
  label: string,
  inner: string
): MatterExcerptFileSegment | null {
  const mediaKind = mediaKindFromLabel(label)
  const fields = new Map<string, string>()
  for (const part of inner.split(/[,;，；]/)) {
    const eqIndex = part.search(/[:=]/)
    if (eqIndex <= 0) {
      continue
    }
    const key = part.slice(0, eqIndex).trim().toLowerCase()
    const value = part.slice(eqIndex + 1).trim()
    if (key && value) {
      fields.set(key, value)
    }
  }
  const fileId = fields.get('fileid') ?? fields.get('dentryuuid')
  const mediaId = fields.get('mediaid')
  const spaceId = fields.get('spaceid')
  const fileName = fields.get('filename') ?? fields.get('name') ?? defaultAttachmentName(mediaKind)
  if (fileId) {
    return {
      kind: 'file',
      source: 'drive',
      resourceId: fileId,
      fileName,
      ...(spaceId ? { spaceId } : {}),
      mediaKind
    }
  }
  if (mediaId) {
    return { kind: 'file', source: 'media', resourceId: mediaId, fileName, mediaKind }
  }
  return null
}

export function matterFileSegmentKey(
  conversationId: string,
  messageId: string,
  source: MatterFileSource,
  resourceId: string
): string {
  return source === 'drive'
    ? `drive\0${resourceId}`
    : `media\0${conversationId}\0${messageId}\0${resourceId}`
}

type SegmentMatch = {
  start: number
  end: number
  segment: Exclude<MatterExcerptSegment, { kind: 'text' }>
}

function mergeStructuredAttachments(
  segments: MatterExcerptSegment[],
  attachments: readonly MatterEvidenceAttachment[]
): void {
  for (const attachment of attachments) {
    if (attachment.kind === 'image' && attachment.source === 'media') {
      if (!segments.some((s) => s.kind === 'image' && s.mediaId === attachment.resourceId)) {
        segments.push({ kind: 'image', mediaId: attachment.resourceId })
      }
      continue
    }
    const existing = segments.find(
      (s): s is MatterExcerptFileSegment =>
        s.kind === 'file' &&
        s.source === attachment.source &&
        s.resourceId === attachment.resourceId
    )
    if (existing) {
      if (!existing.spaceId && attachment.spaceId) {
        existing.spaceId = attachment.spaceId
      }
      if (!existing.url && attachment.url) {
        existing.url = attachment.url
      }
      if (
        attachment.name &&
        (existing.fileName === '未命名文件' ||
          existing.fileName === '视频消息' ||
          existing.fileName === '语音消息')
      ) {
        existing.fileName = attachment.name
      }
    } else {
      const mediaKind =
        attachment.kind === 'video' ? 'video' : attachment.kind === 'audio' ? 'audio' : 'file'
      segments.push({
        kind: 'file',
        source: attachment.source,
        resourceId: attachment.resourceId,
        fileName: attachment.name?.trim() || defaultAttachmentName(mediaKind),
        ...(attachment.spaceId ? { spaceId: attachment.spaceId } : {}),
        ...(attachment.url ? { url: attachment.url } : {}),
        mediaKind
      })
    }
  }
}

export function parseMatterExcerptSegments(
  text: string,
  attachments?: readonly MatterEvidenceAttachment[]
): MatterExcerptSegment[] {
  const sanitized = text.replace(/\r\n?/g, '\n').replace(MATTER_DOWNLOAD_HINT_PATTERN, '')
  const candidates: SegmentMatch[] = []
  for (const match of sanitized.matchAll(MATTER_IMAGE_TAG_PATTERN)) {
    const index = match.index ?? 0
    const mediaId = match[1]?.trim()
    if (mediaId) {
      candidates.push({
        start: index,
        end: index + match[0].length,
        segment: { kind: 'image', mediaId }
      })
    }
  }
  for (const match of sanitized.matchAll(MATTER_PAREN_ATTACHMENT_PATTERN)) {
    const index = match.index ?? 0
    const segment = parseParenAttachmentSegment(match[1] ?? '文件', match[2] ?? '')
    if (segment) {
      candidates.push({ start: index, end: index + match[0].length, segment })
    }
  }
  for (const match of sanitized.matchAll(MATTER_INLINE_FILE_PATTERN)) {
    const index = match.index ?? 0
    const resourceId = match[5]?.trim()
    if (!resourceId) {
      continue
    }
    const mediaKind = mediaKindFromLabel(match[1] ?? '文件')
    const rawName = (match[2] ?? '')
      .trim()
      .replace(/[（(]+$/, '')
      .trim()
    const spaceId = match[3]?.trim() || match[6]?.trim() || undefined
    candidates.push({
      start: index,
      end: index + match[0].length,
      segment: {
        kind: 'file',
        source: (match[4] ?? '').toLowerCase() === 'mediaid' ? 'media' : 'drive',
        resourceId,
        fileName: rawName || defaultAttachmentName(mediaKind),
        ...(spaceId ? { spaceId } : {}),
        mediaKind
      }
    })
  }
  candidates.sort((a, b) => a.start - b.start || b.end - a.end)
  const segments: MatterExcerptSegment[] = []
  let cursor = 0
  for (const match of candidates) {
    if (match.start < cursor) {
      continue
    }
    if (match.start > cursor) {
      const chunk = sanitized
        .slice(cursor, match.start)
        .replace(/^\n+|\n+$/g, '')
        .trim()
      if (chunk) {
        segments.push({ kind: 'text', text: chunk })
      }
    }
    segments.push(match.segment)
    cursor = match.end
  }
  if (cursor < sanitized.length) {
    const tail = sanitized
      .slice(cursor)
      .replace(/^\n+|\n+$/g, '')
      .trim()
    if (tail) {
      segments.push({ kind: 'text', text: tail })
    }
  }
  if (attachments?.length) {
    mergeStructuredAttachments(segments, attachments)
  }
  return segments
}

export function collectMatterEvidenceFileRequests(
  source: Pick<
    MatterEvidence,
    'conversationId' | 'messageId' | 'excerpt' | 'attachments' | 'sourceKind'
  >,
  quoted?: { text: string; messageId?: string | null } | null
): MatterFileRequest[] {
  if (source.sourceKind === 'todo') {
    return []
  }
  const requests: MatterFileRequest[] = []
  const seen = new Set<string>()
  const appendFrom = (
    messageId: string,
    text: string,
    attachments?: readonly MatterEvidenceAttachment[]
  ): void => {
    for (const segment of parseMatterExcerptSegments(text, attachments)) {
      if (segment.kind !== 'file') {
        continue
      }
      const key = matterFileSegmentKey(
        source.conversationId,
        messageId,
        segment.source,
        segment.resourceId
      )
      if (seen.has(key)) {
        continue
      }
      seen.add(key)
      requests.push({
        conversationId: source.conversationId,
        messageId,
        source: segment.source,
        resourceId: segment.resourceId,
        fileName: segment.fileName,
        ...(segment.spaceId ? { spaceId: segment.spaceId } : {})
      })
    }
  }
  const normalized = source.excerpt.replace(/\r\n?/g, '\n')
  const markerIndex = normalized.indexOf('\n引用消息：')
  appendFrom(
    source.messageId,
    markerIndex === -1 ? normalized : normalized.slice(0, markerIndex),
    source.attachments
  )
  if (quoted?.text) {
    appendFrom(quoted.messageId ?? source.messageId, quoted.text)
  }
  return requests
}
