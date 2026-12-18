import { randomUUID } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { basename, extname, join, resolve, sep } from 'node:path'
import { runProcess } from '@orca/process-host'
import type {
  MatterCachedFile,
  MatterFileRequest
} from '../../shared/work-items/matter-collection-types'
import { resolveMatterDwsCommand } from './matter-collection-dws'
import {
  buildMatterFileDownloadArgs,
  chooseMatterCachedFileName,
  copyMatterFileToDestination,
  formatMatterFileDownloadError,
  matterFileCacheKey,
  sanitizeMatterFileName
} from './matter-file-naming'
import type { MatterCollectionStore } from './matter-collection-store'
import { matterFileRequestSchema } from './matter-collection-validation'

export {
  buildMatterFileDownloadArgs,
  chooseMatterCachedFileName,
  copyMatterFileToDestination,
  formatMatterFileDownloadError,
  sanitizeMatterFileName
}

const FILE_DOWNLOAD_TIMEOUT_MS = 180_000
const META_FILENAME = '.meta.json'

export type MatterFileDownloadRunner = (
  profile: string,
  request: MatterFileRequest,
  tempDir: string,
  signal?: AbortSignal
) => Promise<string>

function isContainedPath(parentDir: string, candidatePath: string): boolean {
  const resolvedParent = resolve(parentDir)
  const resolvedCandidate = resolve(candidatePath)
  return resolvedCandidate.startsWith(`${resolvedParent}${sep}`)
}

function resolveDownloadedFile(tempDir: string, stdout: string): string | null {
  const resolvedTemp = resolve(tempDir)
  const completedMatch = stdout.match(/下载完成[:：]\s*(.+)/)
  if (completedMatch?.[1]) {
    const candidate = resolve(completedMatch[1].trim())
    if (isContainedPath(resolvedTemp, candidate) && existsSync(candidate)) {
      const stat = lstatSync(candidate)
      if (!stat.isSymbolicLink() && stat.isFile()) {
        return candidate
      }
    }
  }
  for (const entry of readdirSync(resolvedTemp)) {
    if (entry.startsWith('.')) {
      continue
    }
    const candidate = join(resolvedTemp, entry)
    const stat = lstatSync(candidate)
    if (!stat.isSymbolicLink() && stat.isFile()) {
      return candidate
    }
  }
  return null
}

function moveFileAcrossVolumes(sourcePath: string, targetPath: string): void {
  try {
    renameSync(sourcePath, targetPath)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code
    if (code !== 'EXDEV') {
      throw error
    }
    copyFileSync(sourcePath, targetPath)
    rmSync(sourcePath, { force: true })
  }
}

export async function runDwsFileDownload(
  profile: string,
  request: MatterFileRequest,
  tempDir: string,
  signal?: AbortSignal
): Promise<string> {
  const executable = await resolveMatterDwsCommand()
  if (!executable) {
    throw new Error('未找到 DWS，请先安装并登录')
  }
  const result = await runProcess({
    program: executable,
    args: buildMatterFileDownloadArgs(profile, request, tempDir),
    timeoutMs: FILE_DOWNLOAD_TIMEOUT_MS,
    maxOutputBytes: 1024 * 1024,
    killOnOutputLimit: true,
    signal
  })
  signal?.throwIfAborted()
  if (result.timedOut) {
    throw new Error('文件下载超时，请检查网络后重试')
  }
  if (result.code !== 0) {
    throw new Error(formatMatterFileDownloadError(result.stderr, result.stdout))
  }
  return result.stdout
}

export function readCachedMatterFile(
  profile: string,
  request: MatterFileRequest,
  cacheDir: string
): MatterCachedFile | null {
  const entryDir = join(cacheDir, matterFileCacheKey(profile, request))
  const metaPath = join(entryDir, META_FILENAME)
  if (!existsSync(metaPath)) {
    return null
  }
  try {
    const raw = JSON.parse(readFileSync(metaPath, 'utf8')) as { fileName?: unknown }
    if (typeof raw.fileName !== 'string' || !raw.fileName.trim()) {
      return null
    }
    const fileName = sanitizeMatterFileName(raw.fileName)
    const localPath = resolve(entryDir, fileName)
    if (!isContainedPath(entryDir, localPath) || !existsSync(localPath)) {
      return null
    }
    const stat = lstatSync(localPath)
    if (stat.isSymbolicLink() || !stat.isFile()) {
      return null
    }
    return {
      localPath,
      fileName,
      sizeBytes: stat.size,
      extension: extname(fileName).slice(1).toLowerCase()
    }
  } catch {
    return null
  }
}

export async function downloadMatterFile(
  profile: string,
  request: MatterFileRequest,
  cacheDir: string,
  signal?: AbortSignal,
  runner: MatterFileDownloadRunner = runDwsFileDownload
): Promise<MatterCachedFile> {
  mkdirSync(cacheDir, { recursive: true, mode: 0o700 })
  const cached = readCachedMatterFile(profile, request, cacheDir)
  if (cached) {
    return cached
  }
  const cacheKey = matterFileCacheKey(profile, request)
  const entryDir = join(cacheDir, cacheKey)
  const tempDir = join(cacheDir, `.tmp-${cacheKey.slice(0, 12)}-${randomUUID()}`)
  mkdirSync(tempDir, { recursive: true, mode: 0o700 })
  try {
    const stdout = await runner(profile, request, tempDir, signal)
    signal?.throwIfAborted()
    const downloadedPath = resolveDownloadedFile(tempDir, stdout)
    if (!downloadedPath) {
      throw new Error('文件下载完成但未找到本地文件')
    }
    const downloadedStat = lstatSync(downloadedPath)
    if (downloadedStat.isSymbolicLink() || !downloadedStat.isFile()) {
      throw new Error('下载结果不是有效的常规文件')
    }
    const fileName = chooseMatterCachedFileName(basename(downloadedPath), request.fileName)
    mkdirSync(entryDir, { recursive: true, mode: 0o700 })
    const targetPath = resolve(entryDir, fileName)
    if (!isContainedPath(entryDir, targetPath)) {
      throw new Error('文件名包含非法路径，已拒绝保存')
    }
    const stagingPath = join(entryDir, `.stage-${randomUUID()}`)
    moveFileAcrossVolumes(downloadedPath, stagingPath)
    renameSync(stagingPath, targetPath)
    for (const existing of readdirSync(entryDir)) {
      if (existing !== fileName && existing !== META_FILENAME && !existing.startsWith('.stage-')) {
        rmSync(join(entryDir, existing), { force: true })
      }
    }
    const finalStat = lstatSync(targetPath)
    const extension = extname(fileName).slice(1).toLowerCase()
    const metaStagingPath = join(entryDir, `.stage-meta-${randomUUID()}`)
    writeFileSync(
      metaStagingPath,
      JSON.stringify({
        fileName,
        sizeBytes: finalStat.size,
        extension,
        source: request.source,
        resourceId: request.resourceId,
        downloadedAt: Date.now()
      }),
      { mode: 0o600 }
    )
    renameSync(metaStagingPath, join(entryDir, META_FILENAME))
    return { localPath: targetPath, fileName, sizeBytes: finalStat.size, extension }
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
  }
}

function evidenceHasResource(
  evidence: { excerpt: string; attachments?: readonly { resourceId: string }[] },
  resourceId: string
): boolean {
  return (
    evidence.excerpt.includes(resourceId) ||
    Boolean(evidence.attachments?.some((attachment) => attachment.resourceId === resourceId))
  )
}

export function hasStoredMatterFile(
  database: Pick<MatterCollectionStore, 'message' | 'items'>,
  profile: string,
  request: Pick<MatterFileRequest, 'conversationId' | 'messageId' | 'resourceId'>
): boolean {
  const stored = database.message(profile, request.conversationId, request.messageId)
  if (stored && evidenceHasResource(stored, request.resourceId)) {
    return true
  }
  return database
    .items(profile)
    .some((item) =>
      item.sources.some(
        (source) =>
          source.conversationId === request.conversationId &&
          evidenceHasResource(source, request.resourceId) &&
          (source.messageId === request.messageId ||
            source.quotedMessageId === request.messageId ||
            source.excerpt.includes(request.messageId))
      )
    )
}

export class MatterFileManager {
  private readonly inflight = new Map<string, Promise<MatterCachedFile>>()

  constructor(
    private readonly database: Pick<MatterCollectionStore, 'message' | 'items'>,
    private readonly cacheDir: string,
    private readonly runner: MatterFileDownloadRunner = runDwsFileDownload
  ) {}

  private authorize(profile: string, input: unknown): MatterFileRequest {
    const request = matterFileRequestSchema.parse(input)
    if (!profile) {
      throw new Error('请先配置 DWS 账号后再获取文件')
    }
    if (!hasStoredMatterFile(this.database, profile, request)) {
      throw new Error('未在已收集消息中找到该文件资源')
    }
    return request
  }

  getCached(profile: string, input: unknown): MatterCachedFile | null {
    const request = this.authorize(profile, input)
    return readCachedMatterFile(profile, request, this.cacheDir)
  }

  async download(profile: string, input: unknown, signal?: AbortSignal): Promise<MatterCachedFile> {
    const request = this.authorize(profile, input)
    const cached = readCachedMatterFile(profile, request, this.cacheDir)
    if (cached) {
      return cached
    }
    const key = matterFileCacheKey(profile, request)
    const existing = this.inflight.get(key)
    if (existing) {
      return existing
    }
    const task = downloadMatterFile(profile, request, this.cacheDir, signal, this.runner).finally(
      () => {
        this.inflight.delete(key)
      }
    )
    this.inflight.set(key, task)
    return task
  }
}
