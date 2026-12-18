import {
  File,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo
} from 'lucide-react'
import type {
  MatterCachedFile,
  MatterEvidence,
  MatterFileRequest
} from '../../../../../shared/work-items/matter-collection-types'
import {
  collectMatterEvidenceFileRequests,
  matterFileSegmentKey,
  type MatterExcerptFileSegment
} from './matter-evidence-formatting'
import { parseMatterExcerpt } from './matter-display-formatting'

export const loadedMatterFileCache = new Map<string, MatterCachedFile>()

export async function loadMatterCachedFiles(
  sources: readonly MatterEvidence[]
): Promise<Map<string, MatterCachedFile>> {
  const getCachedFile = window.api.matterCollection?.getCachedFile
  const result = new Map<string, MatterCachedFile>()
  if (!getCachedFile || sources.length === 0) {
    return result
  }
  const requests = new Map<string, MatterFileRequest>()
  for (const source of sources) {
    const parsed = parseMatterExcerpt(source.excerpt)
    for (const request of collectMatterEvidenceFileRequests(source, parsed.quoted)) {
      const key = matterFileSegmentKey(
        request.conversationId,
        request.messageId,
        request.source,
        request.resourceId
      )
      if (!requests.has(key)) {
        requests.set(key, request)
      }
    }
  }
  const entries = await Promise.all(
    [...requests.entries()].map(
      async ([key, request]) => [key, await getCachedFile(request).catch(() => null)] as const
    )
  )
  for (const [key, found] of entries) {
    if (found) {
      loadedMatterFileCache.set(key, found)
      result.set(key, found)
    }
  }
  return result
}

const ARCHIVE_EXTENSIONS = new Set(['zip', 'tar', 'gz', 'tgz', 'bz2', 'xz', '7z', 'rar', 'zst'])
const SPREADSHEET_EXTENSIONS = new Set(['xlsx', 'xls', 'xlsm', 'xlsb', 'csv', 'tsv', 'numbers'])
const DOCUMENT_EXTENSIONS = new Set([
  'pdf',
  'doc',
  'docx',
  'ppt',
  'pptx',
  'key',
  'pages',
  'txt',
  'md',
  'markdown',
  'rtf'
])
const CODE_EXTENSIONS = new Set([
  'json',
  'yaml',
  'yml',
  'xml',
  'html',
  'css',
  'js',
  'jsx',
  'ts',
  'tsx',
  'py',
  'go',
  'java',
  'kt',
  'rs',
  'c',
  'cpp',
  'h',
  'sh',
  'zsh',
  'sql',
  'log',
  'toml',
  'ini',
  'conf'
])
const VIDEO_EXTENSIONS = new Set(['mp4', 'mov', 'avi', 'mkv', 'webm', 'flv', 'm4v', 'wmv'])
const AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'amr', 'wma'])
const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'heic'])

export function cleanMatterIpcError(failure: unknown, fallback: string): string {
  const raw = failure instanceof Error ? failure.message : fallback
  return raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, '') || fallback
}

export function extractMatterFileExtension(fileName: string): string {
  const trimmed = fileName.trim()
  const dotIndex = trimmed.lastIndexOf('.')
  if (dotIndex <= 0 || dotIndex === trimmed.length - 1) {
    return ''
  }
  const ext = trimmed.slice(dotIndex + 1).toLowerCase()
  return /^[a-z0-9]{1,10}$/.test(ext) ? ext : ''
}

export function formatMatterFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return ''
  }
  if (bytes < 1024) {
    return `${bytes} B`
  }
  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex++
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(value >= 10 ? 1 : 2)} ${units[unitIndex]}`
}

export function matterFileTypeBadgeLabel(
  extension: string,
  mediaKind: MatterExcerptFileSegment['mediaKind']
): string {
  if (extension) {
    return extension.toUpperCase()
  }
  if (mediaKind === 'video') {
    return '视频'
  }
  if (mediaKind === 'audio') {
    return '音频'
  }
  return '文件'
}

export function MatterFileTypeIcon({
  extension,
  mediaKind,
  className
}: {
  extension: string
  mediaKind: MatterExcerptFileSegment['mediaKind']
  className?: string
}): React.JSX.Element {
  if (ARCHIVE_EXTENSIONS.has(extension)) {
    return <FileArchive className={className} />
  }
  if (SPREADSHEET_EXTENSIONS.has(extension)) {
    return <FileSpreadsheet className={className} />
  }
  if (CODE_EXTENSIONS.has(extension)) {
    return <FileCode className={className} />
  }
  if (DOCUMENT_EXTENSIONS.has(extension)) {
    return <FileText className={className} />
  }
  if (VIDEO_EXTENSIONS.has(extension) || mediaKind === 'video') {
    return <FileVideo className={className} />
  }
  if (AUDIO_EXTENSIONS.has(extension) || mediaKind === 'audio') {
    return <FileAudio className={className} />
  }
  if (IMAGE_EXTENSIONS.has(extension)) {
    return <FileImage className={className} />
  }
  return <File className={className} />
}
