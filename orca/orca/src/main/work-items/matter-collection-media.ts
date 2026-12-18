import { createHash, randomUUID } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { runProcess } from '@orca/process-host'
import type { MatterMediaAsset } from '../../shared/work-items/matter-collection-types'
import { dwsRecord, resolveMatterDwsCommand } from './matter-collection-dws'
import type { MatterCollectionStore } from './matter-collection-store'
import { matterMediaLoadSchema } from './matter-collection-validation'

const MAX_MATTER_MEDIA_BYTES = 15 * 1024 * 1024
const IMAGE_CACHE_EXTENSIONS = ['png', 'jpg', 'gif', 'webp', 'bmp'] as const

function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export function detectMatterImageMime(
  buffer: Uint8Array
): { mimeType: string; ext: (typeof IMAGE_CACHE_EXTENSIONS)[number] } | null {
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return { mimeType: 'image/png', ext: 'png' }
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' }
  }
  if (buffer.length >= 6) {
    const header = Buffer.from(buffer.subarray(0, 6)).toString('ascii')
    if (header === 'GIF87a' || header === 'GIF89a') {
      return { mimeType: 'image/gif', ext: 'gif' }
    }
  }
  if (
    buffer.length >= 12 &&
    Buffer.from(buffer.subarray(0, 4)).toString('ascii') === 'RIFF' &&
    Buffer.from(buffer.subarray(8, 12)).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: 'webp' }
  }
  if (buffer.length >= 2 && buffer[0] === 0x42 && buffer[1] === 0x4d) {
    return { mimeType: 'image/bmp', ext: 'bmp' }
  }
  return null
}

function readCachedMatterMedia(cacheDir: string, cacheKey: string): MatterMediaAsset | null {
  for (const ext of IMAGE_CACHE_EXTENSIONS) {
    const filePath = join(cacheDir, `${cacheKey}.${ext}`)
    if (!existsSync(filePath)) {
      continue
    }
    const stat = statSync(filePath)
    if (!stat.isFile() || stat.size === 0 || stat.size > MAX_MATTER_MEDIA_BYTES) {
      continue
    }
    const buffer = readFileSync(filePath)
    const detected = detectMatterImageMime(buffer)
    if (!detected) {
      continue
    }
    return {
      dataUrl: `data:${detected.mimeType};base64,${buffer.toString('base64')}`,
      mimeType: detected.mimeType
    }
  }
  return null
}

export function formatMatterMediaDownloadError(stderr: string, stdout = ''): string {
  const raw = stderr.trim() || stdout.trim()
  if (!raw) {
    return '图片下载失败，请检查 DWS 登录状态和会话权限'
  }
  try {
    const parsed = dwsRecord(JSON.parse(raw))
    const nested = dwsRecord(parsed.error)
    const serverCode = asString(nested.server_error_code) || asString(parsed.errorCode)
    const message =
      asString(nested.message) || asString(parsed.errorMsg) || asString(parsed.message)
    if (serverCode === 'NO_PERMISSION' || message.includes('AUTH_PERMISSION_DENIED')) {
      return '无权限下载该图片（可能已过期或无访问权限）'
    }
    if (message) {
      return `图片下载失败：${message.split('\n')[0]?.trim().slice(0, 200)}`
    }
  } catch {
    // Non-JSON stderr falls back to concise first-line text.
  }
  return `图片下载失败：${raw.slice(0, 240)}`
}

function resolveDownloadedMediaFile(tempDir: string, stdout: string): string | null {
  const resolvedTemp = resolve(tempDir)
  const completedMatch = stdout.match(/下载完成[:：]\s*(.+)/)
  if (completedMatch?.[1]) {
    const candidate = resolve(completedMatch[1].trim())
    if (
      candidate.startsWith(`${resolvedTemp}${sep}`) &&
      existsSync(candidate) &&
      statSync(candidate).isFile()
    ) {
      return candidate
    }
  }
  for (const entry of readdirSync(resolvedTemp)) {
    if (entry.startsWith('.')) {
      continue
    }
    const candidate = join(resolvedTemp, entry)
    if (statSync(candidate).isFile()) {
      return candidate
    }
  }
  return null
}

async function runDwsMediaDownload(
  profile: string,
  request: { conversationId: string; messageId: string; mediaId: string },
  tempDir: string,
  signal?: AbortSignal
): Promise<string> {
  const executable = await resolveMatterDwsCommand()
  if (!executable) {
    throw new Error('未找到 DWS，请先安装并登录')
  }
  const result = await runProcess({
    program: executable,
    args: [
      ...(profile ? ['--profile', profile] : []),
      'chat',
      'message',
      'download-media',
      '--type',
      'mediaId',
      '--resource-id',
      request.mediaId,
      '--message-id',
      request.messageId,
      '--open-conversation-id',
      request.conversationId,
      '--output',
      tempDir
    ],
    timeoutMs: 45000,
    maxOutputBytes: 1024 * 1024,
    killOnOutputLimit: true,
    signal
  })
  signal?.throwIfAborted()
  if (result.timedOut) {
    throw new Error('图片下载超时，请重试')
  }
  if (result.code !== 0) {
    throw new Error(formatMatterMediaDownloadError(result.stderr, result.stdout))
  }
  return result.stdout
}

export async function downloadMatterMedia(
  profile: string,
  request: { conversationId: string; messageId: string; mediaId: string },
  cacheDir: string,
  signal?: AbortSignal
): Promise<MatterMediaAsset> {
  mkdirSync(cacheDir, { recursive: true, mode: 0o700 })
  const cacheKey = createHash('sha256')
    .update(JSON.stringify([profile, request.conversationId, request.messageId, request.mediaId]))
    .digest('hex')
  const cached = readCachedMatterMedia(cacheDir, cacheKey)
  if (cached) {
    return cached
  }
  const tempDir = join(cacheDir, `.tmp-${cacheKey.slice(0, 12)}-${randomUUID()}`)
  mkdirSync(tempDir, { recursive: true, mode: 0o700 })
  try {
    const stdout = await runDwsMediaDownload(profile, request, tempDir, signal)
    const filePath = resolveDownloadedMediaFile(tempDir, stdout)
    if (!filePath) {
      throw new Error('图片下载完成但未找到图片文件')
    }
    const stat = statSync(filePath)
    if (stat.size === 0) {
      throw new Error('下载的图片文件为空')
    }
    if (stat.size > MAX_MATTER_MEDIA_BYTES) {
      throw new Error('图片体积超过 15MB 限制，暂不支持直接预览')
    }
    const buffer = readFileSync(filePath)
    const detected = detectMatterImageMime(buffer)
    if (!detected) {
      throw new Error('下载的文件不是受支持的图片格式')
    }
    const targetPath = join(cacheDir, `${cacheKey}.${detected.ext}`)
    const stagingPath = join(cacheDir, `.stage-${cacheKey}-${randomUUID()}.${detected.ext}`)
    writeFileSync(stagingPath, buffer, { mode: 0o600 })
    renameSync(stagingPath, targetPath)
    return {
      dataUrl: `data:${detected.mimeType};base64,${buffer.toString('base64')}`,
      mimeType: detected.mimeType
    }
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
  }
}

export function hasStoredMatterMedia(
  database: Pick<MatterCollectionStore, 'message' | 'items'>,
  profile: string,
  conversationId: string,
  messageId: string,
  mediaId: string
): boolean {
  const stored = database.message(profile, conversationId, messageId)
  if (stored && stored.excerpt.includes(mediaId)) {
    return true
  }
  return database
    .items(profile)
    .some((item) =>
      item.sources.some(
        (source) =>
          source.conversationId === conversationId &&
          source.excerpt.includes(mediaId) &&
          (source.messageId === messageId ||
            source.quotedMessageId === messageId ||
            source.excerpt.includes(messageId))
      )
    )
}

export class MatterMediaLoader {
  private readonly inflight = new Map<string, Promise<MatterMediaAsset>>()

  constructor(
    private readonly database: Pick<MatterCollectionStore, 'message' | 'items'>,
    private readonly cacheDir: string
  ) {}

  async load(profile: string, input: unknown, signal?: AbortSignal): Promise<MatterMediaAsset> {
    const request = matterMediaLoadSchema.parse(input)
    if (!profile) {
      throw new Error('请先配置 DWS 账号后再加载图片')
    }
    if (
      !hasStoredMatterMedia(
        this.database,
        profile,
        request.conversationId,
        request.messageId,
        request.mediaId
      )
    ) {
      throw new Error('未在已收集消息中找到该图片资源')
    }
    const key = JSON.stringify([
      profile,
      request.conversationId,
      request.messageId,
      request.mediaId
    ])
    const existing = this.inflight.get(key)
    if (existing) {
      return existing
    }
    const task = downloadMatterMedia(profile, request, this.cacheDir, signal).finally(() => {
      this.inflight.delete(key)
    })
    this.inflight.set(key, task)
    return task
  }
}
