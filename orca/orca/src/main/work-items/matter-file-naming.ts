import { createHash } from 'node:crypto'
import { copyFile } from 'node:fs/promises'
import { extname } from 'node:path'
import type { MatterFileRequest } from '../../shared/work-items/matter-collection-types'
import {
  cleanupLocalTransferPath,
  createSiblingTransferPath,
  inspectDownloadDestination,
  promoteDownloadedFile
} from '../ipc/filesystem/downloads/filesystem-download-promotion'
import { sanitizeLocalDownloadFilename } from '../ipc/filesystem/downloads/local-download-filename'
import { dwsRecord } from './matter-collection-dws'

export function matterFileCacheKey(profile: string, request: MatterFileRequest): string {
  const identity =
    request.source === 'drive'
      ? [profile, 'drive', request.resourceId]
      : [profile, 'media', request.conversationId, request.messageId, request.resourceId]
  return createHash('sha256').update(JSON.stringify(identity)).digest('hex').slice(0, 32)
}

export async function copyMatterFileToDestination(
  sourcePath: string,
  destinationPath: string
): Promise<void> {
  const { existed } = await inspectDownloadDestination(destinationPath)
  const tempPath = createSiblingTransferPath(destinationPath, 'matter-file')
  let promoted = false
  try {
    await copyFile(sourcePath, tempPath)
    await promoteDownloadedFile(tempPath, destinationPath, existed)
    promoted = true
  } finally {
    if (!promoted) {
      await cleanupLocalTransferPath(tempPath)
    }
  }
}

const MAX_FILENAME_UTF8_BYTES = 180
const MAX_EXTENSION_UTF8_BYTES = 24
const GENERIC_DOWNLOAD_BASENAMES = new Set(['download', 'download.bin', 'file', '未命名文件'])

function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function truncateUtf8(value: string, maxBytes: number): string {
  if (Buffer.byteLength(value, 'utf8') <= maxBytes) {
    return value
  }
  let bytes = 0
  let result = ''
  for (const char of value) {
    const size = Buffer.byteLength(char, 'utf8')
    if (bytes + size > maxBytes) {
      break
    }
    bytes += size
    result += char
  }
  return result
}

export function sanitizeMatterFileName(
  rawName: string | undefined,
  fallback = 'attachment'
): string {
  const safeFallback = sanitizeLocalDownloadFilename(fallback.replace(/^\.+/, '') || 'attachment')
  const trimmed = (rawName ?? '').trim()
  if (!trimmed) {
    return safeFallback
  }
  const segments = trimmed.split(/[/\\]+/).filter(Boolean)
  const leaf = segments.at(-1) ?? ''
  const withoutLeadingDots = leaf.replace(/^\.+/, '')
  if (!withoutLeadingDots) {
    return safeFallback
  }
  const sanitized = sanitizeLocalDownloadFilename(withoutLeadingDots)
  if (!sanitized || (sanitized === 'download' && withoutLeadingDots.toLowerCase() !== 'download')) {
    return safeFallback
  }
  if (Buffer.byteLength(sanitized, 'utf8') <= MAX_FILENAME_UTF8_BYTES) {
    return sanitized
  }
  const ext = extname(sanitized)
  const validExt =
    ext.length > 1 && Buffer.byteLength(ext, 'utf8') <= MAX_EXTENSION_UTF8_BYTES ? ext : ''
  const stem = validExt ? sanitized.slice(0, -validExt.length) : sanitized
  const clippedStem = truncateUtf8(
    stem,
    MAX_FILENAME_UTF8_BYTES - Buffer.byteLength(validExt, 'utf8')
  ).replace(/[. ]+$/g, '')
  return `${clippedStem || safeFallback}${validExt}`
}

function tryDecodeFilename(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export function chooseMatterCachedFileName(
  downloadedBasename: string,
  requestedName?: string
): string {
  const decodedDownloaded = tryDecodeFilename(downloadedBasename).trim()
  const cleanRequested = (requestedName ?? '').trim()
  const hasUsefulRequest =
    cleanRequested.length > 0 && !GENERIC_DOWNLOAD_BASENAMES.has(cleanRequested.toLowerCase())
  if (hasUsefulRequest) {
    const requestedExt = extname(cleanRequested)
    const downloadedExt = extname(decodedDownloaded)
    if (!requestedExt && downloadedExt && downloadedExt.toLowerCase() !== '.bin') {
      return sanitizeMatterFileName(`${cleanRequested}${downloadedExt}`)
    }
    return sanitizeMatterFileName(cleanRequested)
  }
  if (decodedDownloaded && !GENERIC_DOWNLOAD_BASENAMES.has(decodedDownloaded.toLowerCase())) {
    return sanitizeMatterFileName(decodedDownloaded)
  }
  return sanitizeMatterFileName(decodedDownloaded || cleanRequested, 'attachment')
}

export function buildMatterFileDownloadArgs(
  profile: string,
  request: MatterFileRequest,
  tempDir: string
): string[] {
  const prefix = profile ? ['--profile', profile] : []
  if (request.source === 'drive') {
    return [
      ...prefix,
      'drive',
      'download',
      '--node',
      request.resourceId,
      ...(request.spaceId ? ['--space-id', request.spaceId] : []),
      '--output',
      tempDir
    ]
  }
  return [
    ...prefix,
    'chat',
    'message',
    'download-media',
    '--type',
    'mediaId',
    '--resource-id',
    request.resourceId,
    '--message-id',
    request.messageId,
    '--open-conversation-id',
    request.conversationId,
    '--output',
    tempDir
  ]
}

export function formatMatterFileDownloadError(stderr: string, stdout = ''): string {
  const raw = stderr.trim() || stdout.trim()
  if (!raw) {
    return '文件下载失败，请检查 DWS 登录状态和会话权限'
  }
  try {
    const parsed = dwsRecord(JSON.parse(raw))
    const nested = dwsRecord(parsed.error)
    const serverCode = asString(nested.server_error_code) || asString(parsed.errorCode)
    const message =
      asString(nested.message) || asString(parsed.errorMsg) || asString(parsed.message)
    if (serverCode === 'NO_PERMISSION' || message.includes('AUTH_PERMISSION_DENIED')) {
      return '无权限下载该文件（可能已过期或无访问权限）'
    }
    if (
      serverCode === 'invalidRequest.resource.notFound' ||
      message.includes('RESOURCE_NOT_FOUND') ||
      message.includes('TABLE_NOT_FOUND') ||
      /requested resource not found/i.test(message)
    ) {
      return '未找到该文件（可能已被删除或链接已失效）'
    }
    if (/NOT_LOGIN|UNAUTHENTICATED|unauthorized|token.*expired/i.test(`${serverCode} ${message}`)) {
      return 'DWS 登录已失效，请重新登录后重试'
    }
    if (message) {
      return `文件下载失败：${message.split('\n')[0]?.trim().slice(0, 200)}`
    }
  } catch {
    // Non-JSON stderr falls back to concise first-line text.
  }
  if (/NO_PERMISSION|AUTH_PERMISSION_DENIED/i.test(raw)) {
    return '无权限下载该文件（可能已过期或无访问权限）'
  }
  if (/RESOURCE_NOT_FOUND|TABLE_NOT_FOUND|notFound|requested resource not found/i.test(raw)) {
    return '未找到该文件（可能已被删除或链接已失效）'
  }
  return `文件下载失败：${raw.split('\n')[0]?.trim().slice(0, 240)}`
}
