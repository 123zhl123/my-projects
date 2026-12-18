import { useEffect, useState } from 'react'
import { Copy, Download, ExternalLink, FolderOpen, Loader2, RefreshCw, Save } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/class-names'
import type {
  MatterCachedFile,
  MatterFileRequest
} from '../../../../../shared/work-items/matter-collection-types'
import { matterFileSegmentKey, type MatterExcerptFileSegment } from './matter-evidence-formatting'
import {
  cleanMatterIpcError,
  extractMatterFileExtension,
  formatMatterFileSize,
  loadedMatterFileCache,
  MatterFileTypeIcon,
  matterFileTypeBadgeLabel
} from './matter-file-presentation'

export function MatterEvidenceFileCard({
  conversationId,
  messageId,
  segment,
  compact = false
}: {
  conversationId: string
  messageId: string
  segment: MatterExcerptFileSegment
  compact?: boolean
}): React.JSX.Element {
  const cacheKey = matterFileSegmentKey(
    conversationId,
    messageId,
    segment.source,
    segment.resourceId
  )
  const [cached, setCached] = useState<MatterCachedFile | null>(
    () => loadedMatterFileCache.get(cacheKey) ?? null
  )
  const [busyAction, setBusyAction] = useState<'download' | 'open' | 'reveal' | 'save' | null>(null)
  const [error, setError] = useState('')

  const request: MatterFileRequest = {
    conversationId,
    messageId,
    source: segment.source,
    resourceId: segment.resourceId,
    fileName: segment.fileName,
    ...(segment.spaceId ? { spaceId: segment.spaceId } : {})
  }

  useEffect(() => {
    const getCachedFile = window.api.matterCollection?.getCachedFile
    if (!getCachedFile) {
      return
    }
    let cancelled = false
    void getCachedFile({
      conversationId,
      messageId,
      source: segment.source,
      resourceId: segment.resourceId,
      fileName: segment.fileName,
      ...(segment.spaceId ? { spaceId: segment.spaceId } : {})
    })
      .then((found) => {
        if (cancelled) {
          return
        }
        if (found) {
          loadedMatterFileCache.set(cacheKey, found)
          setCached(found)
        } else {
          loadedMatterFileCache.delete(cacheKey)
          setCached(null)
        }
      })
      .catch(() => {
        // Ignore silent cache probe failures; explicit actions surface errors inline.
      })
    return () => {
      cancelled = true
    }
  }, [
    cacheKey,
    conversationId,
    messageId,
    segment.fileName,
    segment.resourceId,
    segment.source,
    segment.spaceId
  ])

  const isMac = typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac')
  const revealLabel = isMac ? '在访达中显示' : '在文件夹中显示'
  const displayName = cached?.fileName || segment.fileName
  const extension = cached?.extension || extractMatterFileExtension(displayName)
  const badgeLabel = matterFileTypeBadgeLabel(extension, segment.mediaKind)
  const busy = busyAction !== null

  const refreshCachedRecord = async (): Promise<void> => {
    const found = await window.api.matterCollection?.getCachedFile?.(request).catch(() => null)
    if (found) {
      loadedMatterFileCache.set(cacheKey, found)
      setCached(found)
    }
  }

  const runAction = async (
    action: 'download' | 'open' | 'reveal' | 'save',
    fallbackError: string,
    task: () => Promise<void>
  ): Promise<void> => {
    if (busy) {
      return
    }
    setBusyAction(action)
    setError('')
    try {
      await task()
    } catch (failure) {
      setError(cleanMatterIpcError(failure, fallbackError))
    } finally {
      setBusyAction(null)
    }
  }

  const handleDownload = (): void => {
    void runAction('download', '文件下载失败', async () => {
      if (!window.api.matterCollection?.downloadFile) {
        throw new Error('当前环境暂不支持下载聊天文件')
      }
      const downloaded = await window.api.matterCollection.downloadFile(request)
      loadedMatterFileCache.set(cacheKey, downloaded)
      setCached(downloaded)
      toast.success(`文件已下载：${downloaded.fileName}`)
    })
  }

  const handleOpen = (): void => {
    void runAction('open', '打开文件失败', async () => {
      if (!window.api.matterCollection?.openFile) {
        throw new Error('当前环境暂不支持打开聊天文件')
      }
      const result = await window.api.matterCollection.openFile(request)
      await refreshCachedRecord()
      if (result.status === 'revealed') {
        toast.info(
          isMac
            ? '已在访达中定位该文件（安全原因未直接解压或运行）'
            : '已在文件夹中定位该文件（安全原因未直接解压或运行）'
        )
      }
    })
  }

  const handleReveal = (): void => {
    void runAction('reveal', '定位文件失败', async () => {
      if (!window.api.matterCollection?.revealFile) {
        throw new Error('当前环境暂不支持定位聊天文件')
      }
      await window.api.matterCollection.revealFile(request)
      await refreshCachedRecord()
    })
  }

  const handleSaveAs = (): void => {
    void runAction('save', '另存为失败', async () => {
      if (!window.api.matterCollection?.saveFileAs) {
        throw new Error('当前环境暂不支持另存聊天文件')
      }
      const result = await window.api.matterCollection.saveFileAs(request)
      await refreshCachedRecord()
      if (!result.canceled) {
        toast.success(`文件已保存到：${result.destinationPath}`)
      }
    })
  }

  const handleCopyPath = async (): Promise<void> => {
    if (!cached?.localPath) {
      return
    }
    try {
      await window.api.ui.writeClipboardText(cached.localPath)
      toast.success('已复制本地文件路径')
    } catch (failure) {
      setError(cleanMatterIpcError(failure, '复制路径失败'))
    }
  }

  const statusText =
    busyAction === 'download'
      ? '正在下载…'
      : busyAction === 'save'
        ? '准备另存为…'
        : busyAction === 'open'
          ? '正在打开…'
          : busyAction === 'reveal'
            ? '正在定位…'
            : cached
              ? `已下载${cached.sizeBytes >= 0 ? ` · ${formatMatterFileSize(cached.sizeBytes)}` : ''}`
              : '点击获取文件'

  return (
    <div
      data-slot="matter-evidence-file"
      data-file-state={busy ? 'loading' : error ? 'error' : cached ? 'downloaded' : 'idle'}
      data-file-resource-id={segment.resourceId}
      className={cn(
        'w-full min-w-0 max-w-full rounded-lg border border-border/80 bg-background/90 text-foreground shadow-2xs',
        compact ? 'px-2.5 py-2' : 'px-3 py-2.5'
      )}
    >
      <div className="flex items-center gap-2.5">
        <div
          className={cn(
            'flex shrink-0 items-center justify-center rounded-md border border-border/70 bg-muted/60 text-muted-foreground',
            compact ? 'size-8' : 'size-9'
          )}
          aria-hidden="true"
        >
          <MatterFileTypeIcon
            extension={extension}
            mediaKind={segment.mediaKind}
            className={compact ? 'size-4' : 'size-[18px]'}
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-medium text-foreground" title={displayName}>
            {displayName}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-2xs text-muted-foreground">
            <span className="rounded bg-muted px-1.5 py-px font-mono text-3xs font-medium text-foreground/75">
              {badgeLabel}
            </span>
            <span className="tabular-nums">{statusText}</span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {cached ? (
            <>
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={busy}
                className="h-7 px-2 text-2xs"
                onClick={handleOpen}
              >
                {busyAction === 'open' ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <ExternalLink className="size-3" />
                )}
                打开
              </Button>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    disabled={busy}
                    aria-label={revealLabel}
                    className="size-7 text-muted-foreground hover:text-foreground"
                    onClick={handleReveal}
                  >
                    {busyAction === 'reveal' ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <FolderOpen className="size-3.5" />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={4}>
                  {revealLabel}
                </TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    disabled={busy}
                    aria-label="另存为"
                    className="size-7 text-muted-foreground hover:text-foreground"
                    onClick={handleSaveAs}
                  >
                    {busyAction === 'save' ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Save className="size-3.5" />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={4}>
                  另存为
                </TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    disabled={busy}
                    aria-label="复制本地路径"
                    className="size-7 text-muted-foreground hover:text-foreground"
                    onClick={() => void handleCopyPath()}
                  >
                    <Copy className="size-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={4}>
                  复制本地路径
                </TooltipContent>
              </Tooltip>
            </>
          ) : (
            <>
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={busy}
                className="h-7 px-2.5 text-2xs"
                onClick={handleDownload}
              >
                {busyAction === 'download' ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : error ? (
                  <RefreshCw className="size-3" />
                ) : (
                  <Download className="size-3" />
                )}
                {busyAction === 'download' ? '下载中' : error ? '重试' : '下载'}
              </Button>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    disabled={busy}
                    aria-label="另存为"
                    className="size-7 text-muted-foreground hover:text-foreground"
                    onClick={handleSaveAs}
                  >
                    {busyAction === 'save' ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Save className="size-3.5" />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={4}>
                  另存为
                </TooltipContent>
              </Tooltip>
            </>
          )}
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="mt-2 rounded-md border border-destructive/25 bg-destructive/5 px-2.5 py-1.5 text-2xs leading-relaxed break-words text-destructive"
        >
          {error}
        </div>
      ) : null}
    </div>
  )
}
