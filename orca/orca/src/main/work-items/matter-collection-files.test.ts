import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildMatterFileDownloadArgs,
  chooseMatterCachedFileName,
  copyMatterFileToDestination,
  formatMatterFileDownloadError,
  MatterFileManager,
  sanitizeMatterFileName
} from './matter-collection-files'
import { MatterCollectionStore } from './matter-collection-store'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'orca-matter-files-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('matter-collection-files', () => {
  it('sanitizes traversal paths, dotfiles, reserved Windows names, and oversized UTF-8 filenames', () => {
    expect(sanitizeMatterFileName('../../etc/passwd')).toBe('passwd')
    expect(sanitizeMatterFileName('C:\\Users\\evil\\..\\secret.pdf')).toBe('secret.pdf')
    expect(sanitizeMatterFileName('.meta.json')).toBe('meta.json')
    expect(sanitizeMatterFileName('...')).toBe('attachment')
    expect(sanitizeMatterFileName('CON.txt')).toBe('attachment')
    expect(sanitizeMatterFileName('report:2026*final?.xlsx')).toBe('report_2026_final_.xlsx')

    const longChinese = `${'项目架构设计方案'.repeat(20)}.docx`
    const sanitizedLong = sanitizeMatterFileName(longChinese)
    expect(sanitizedLong.endsWith('.docx')).toBe(true)
    expect(Buffer.byteLength(sanitizedLong, 'utf8')).toBeLessThanOrEqual(180)

    expect(chooseMatterCachedFileName('2026%20%E6%96%B9%E6%A1%88.pdf')).toBe('2026 方案.pdf')
    expect(chooseMatterCachedFileName('download.bin', 'dws-ant.zip')).toBe('dws-ant.zip')
    expect(chooseMatterCachedFileName('abc123.mp4', '视频消息')).toBe('视频消息.mp4')
  })

  it('builds CLI download arguments and formats DWS error responses accurately', () => {
    expect(
      buildMatterFileDownloadArgs(
        'corp:446055',
        {
          conversationId: 'cid-1',
          messageId: 'msg-1',
          source: 'drive',
          resourceId: 'GZLxjv9VGQGllDRrIqD6bjBz86EDybno',
          spaceId: '29289837364'
        },
        '/tmp/dl'
      )
    ).toEqual([
      '--profile',
      'corp:446055',
      'drive',
      'download',
      '--node',
      'GZLxjv9VGQGllDRrIqD6bjBz86EDybno',
      '--space-id',
      '29289837364',
      '--output',
      '/tmp/dl'
    ])

    expect(
      buildMatterFileDownloadArgs(
        'corp:446055',
        {
          conversationId: 'cid-1',
          messageId: 'msg-1',
          source: 'media',
          resourceId: '@media123'
        },
        '/tmp/dl'
      )
    ).toEqual([
      '--profile',
      'corp:446055',
      'chat',
      'message',
      'download-media',
      '--type',
      'mediaId',
      '--resource-id',
      '@media123',
      '--message-id',
      'msg-1',
      '--open-conversation-id',
      'cid-1',
      '--output',
      '/tmp/dl'
    ])

    expect(
      formatMatterFileDownloadError(
        JSON.stringify({
          error: {
            server_error_code: 'NO_PERMISSION',
            message: '[AUTH_PERMISSION_DENIED] Permission denied'
          }
        })
      )
    ).toBe('无权限下载该文件（可能已过期或无访问权限）')
    expect(
      formatMatterFileDownloadError(
        JSON.stringify({
          error: {
            server_error_code: 'invalidRequest.resource.notFound',
            message: '[RESOURCE_NOT_FOUND] Requested resource not found'
          }
        })
      )
    ).toBe('未找到该文件（可能已被删除或链接已失效）')
    expect(
      formatMatterFileDownloadError(
        JSON.stringify({
          error: {
            message: '[TABLE_NOT_FOUND] Requested resource not found'
          }
        })
      )
    ).toBe('未找到该文件（可能已被删除或链接已失效）')
  })

  it('authorizes stored files, deduplicates concurrent downloads, caches across types without collisions, and copies safely', async () => {
    const root = makeTempDir()
    const store = new MatterCollectionStore(join(root, 'matter.sqlite'))
    const profile = 'ding123:446055'
    try {
      store.ingest([
        {
          profile,
          kind: 'group',
          key: 'k-zip',
          conversationId: 'cid-1',
          conversationName: '知识引擎小分队',
          messageId: 'msg-zip',
          senderName: '初离',
          sentAt: 1796181229000,
          excerpt:
            '[文件] dws-ant.zip fileId: FILE_ZIP_1 注意：如需下载使用dws drive download命令下载'
        },
        {
          profile,
          kind: 'group',
          key: 'k-pdf-1',
          conversationId: 'cid-1',
          conversationName: '知识引擎小分队',
          messageId: 'msg-pdf-1',
          senderName: '艾雅',
          sentAt: 1796181230000,
          excerpt: '[文件] report.pdf fileId: FILE_PDF_1'
        },
        {
          profile,
          kind: 'group',
          key: 'k-pdf-2',
          conversationId: 'cid-1',
          conversationName: '知识引擎小分队',
          messageId: 'msg-pdf-2',
          senderName: '故黎',
          sentAt: 1796181231000,
          excerpt: '已上传新版',
          attachments: [
            {
              kind: 'file',
              source: 'drive',
              resourceId: 'FILE_PDF_2',
              name: 'report.pdf'
            }
          ]
        },
        {
          profile,
          kind: 'group',
          key: 'k-empty',
          conversationId: 'cid-1',
          conversationName: '知识引擎小分队',
          messageId: 'msg-empty',
          senderName: '故黎',
          sentAt: 1796181232000,
          excerpt: '[文件] README fileId: FILE_README'
        }
      ])

      const calls: string[] = []
      const manager = new MatterFileManager(
        store,
        join(root, 'matter-files'),
        async (_p, req, tempDir) => {
          calls.push(req.resourceId)
          await new Promise((resolvePromise) => setTimeout(resolvePromise, 20))
          const target = join(tempDir, req.fileName || 'downloaded.bin')
          const payload =
            req.resourceId === 'FILE_ZIP_1'
              ? Buffer.from('PK\x03\x04zip-bytes')
              : req.resourceId === 'FILE_PDF_1'
                ? Buffer.from('%PDF-1.7-first')
                : req.resourceId === 'FILE_PDF_2'
                  ? Buffer.from('%PDF-1.7-second')
                  : Buffer.alloc(0)
          writeFileSync(target, payload)
          return `[INFO] 下载完成: ${target}\n`
        }
      )

      const zipReq = {
        conversationId: 'cid-1',
        messageId: 'msg-zip',
        source: 'drive' as const,
        resourceId: 'FILE_ZIP_1',
        fileName: 'dws-ant.zip'
      }

      // Unauthorized fileId is rejected before invoking download runner.
      await expect(
        manager.download(profile, { ...zipReq, resourceId: 'UNTRUSTED_FILE_ID' })
      ).rejects.toThrow('未在已收集消息中找到该文件资源')
      expect(calls).toHaveLength(0)

      expect(manager.getCached(profile, zipReq)).toBeNull()

      // Concurrent downloads for the same resource deduplicate into one runner call.
      const [first, second] = await Promise.all([
        manager.download(profile, zipReq),
        manager.download(profile, zipReq)
      ])
      expect(calls).toEqual(['FILE_ZIP_1'])
      expect(first).toEqual(second)
      expect(first.fileName).toBe('dws-ant.zip')
      expect(first.extension).toBe('zip')
      expect(first.sizeBytes).toBe(Buffer.from('PK\x03\x04zip-bytes').length)
      expect(manager.getCached(profile, zipReq)).toEqual(first)

      // Subsequent download hits disk cache without re-invoking runner.
      const third = await manager.download(profile, zipReq)
      expect(third).toEqual(first)
      expect(calls).toEqual(['FILE_ZIP_1'])

      // Same filename under two distinct fileIds never collide on disk.
      const pdf1 = await manager.download(profile, {
        conversationId: 'cid-1',
        messageId: 'msg-pdf-1',
        source: 'drive',
        resourceId: 'FILE_PDF_1',
        fileName: 'report.pdf'
      })
      const pdf2 = await manager.download(profile, {
        conversationId: 'cid-1',
        messageId: 'msg-pdf-2',
        source: 'drive',
        resourceId: 'FILE_PDF_2',
        fileName: 'report.pdf'
      })
      expect(pdf1.localPath).not.toBe(pdf2.localPath)
      expect(readFileSync(pdf1.localPath, 'utf8')).toBe('%PDF-1.7-first')
      expect(readFileSync(pdf2.localPath, 'utf8')).toBe('%PDF-1.7-second')

      // Extensionless 0-byte files are supported too.
      const readme = await manager.download(profile, {
        conversationId: 'cid-1',
        messageId: 'msg-empty',
        source: 'drive',
        resourceId: 'FILE_README',
        fileName: 'README'
      })
      expect(readme.fileName).toBe('README')
      expect(readme.extension).toBe('')
      expect(readme.sizeBytes).toBe(0)

      // Atomic Save-As copy works for both new and existing destination files.
      const destPath = join(root, 'exported.zip')
      await copyMatterFileToDestination(first.localPath, destPath)
      expect(readFileSync(destPath, 'utf8')).toBe('PK\x03\x04zip-bytes')
      await copyMatterFileToDestination(pdf2.localPath, destPath)
      expect(readFileSync(destPath, 'utf8')).toBe('%PDF-1.7-second')
    } finally {
      store.close()
    }
  })
})
