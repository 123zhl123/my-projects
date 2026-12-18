import { useEffect, useState } from 'react'
import { ImageIcon, ImageOff, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import type { MatterMediaAsset } from '../../../../../shared/work-items/matter-collection-types'
import type { MatterExcerptSegment } from './matter-evidence-formatting'
import { MatterEvidenceFileCard } from './MatterEvidenceFile'

const loadedMatterMediaCache = new Map<string, MatterMediaAsset>()

export function MatterSegmentList({
  segments,
  conversationId,
  messageId,
  clampText = false,
  compactImages = false,
  onPreviewImage
}: {
  segments: readonly MatterExcerptSegment[]
  conversationId: string
  messageId: string
  clampText?: boolean
  compactImages?: boolean
  onPreviewImage: (dataUrl: string) => void
}): React.JSX.Element {
  return (
    <div className="space-y-2">
      {segments.map((segment, index) =>
        segment.kind === 'text' ? (
          <p
            key={`text-${index}`}
            className={cn('whitespace-pre-wrap break-words', clampText && 'line-clamp-5')}
          >
            {segment.text}
          </p>
        ) : segment.kind === 'image' ? (
          <MatterEvidenceImage
            key={`image-${segment.mediaId}-${index}`}
            conversationId={conversationId}
            messageId={messageId}
            mediaId={segment.mediaId}
            compact={compactImages}
            onPreview={onPreviewImage}
          />
        ) : (
          <MatterEvidenceFileCard
            key={`file-${segment.source}-${segment.resourceId}-${index}`}
            conversationId={conversationId}
            messageId={messageId}
            segment={segment}
            compact={compactImages}
          />
        )
      )}
    </div>
  )
}

function MatterEvidenceImage({
  conversationId,
  messageId,
  mediaId,
  compact = false,
  onPreview
}: {
  conversationId: string
  messageId: string
  mediaId: string
  compact?: boolean
  onPreview: (dataUrl: string) => void
}): React.JSX.Element {
  const cacheKey = `${conversationId}\0${messageId}\0${mediaId}`
  const cached = loadedMatterMediaCache.get(cacheKey) ?? null
  const [asset, setAsset] = useState<MatterMediaAsset | null>(cached)
  const [loading, setLoading] = useState(!cached)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const existing = loadedMatterMediaCache.get(cacheKey)
    if (existing) {
      setAsset(existing)
      setLoading(false)
      setError('')
      return
    }
    if (!window.api.matterCollection?.loadMedia) {
      setLoading(false)
      setError('当前环境暂不支持加载聊天图片')
      return
    }
    let cancelled = false
    setLoading(true)
    setError('')
    void window.api.matterCollection
      .loadMedia({ conversationId, messageId, mediaId })
      .then((loaded) => {
        loadedMatterMediaCache.set(cacheKey, loaded)
        if (!cancelled) {
          setAsset(loaded)
          setLoading(false)
        }
      })
      .catch((failure: unknown) => {
        if (!cancelled) {
          setLoading(false)
          const raw = failure instanceof Error ? failure.message : '图片加载失败'
          setError(raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, ''))
        }
      })
    return () => {
      cancelled = true
    }
  }, [attempt, cacheKey, conversationId, mediaId, messageId])

  if (loading) {
    return (
      <div
        className={cn(
          'flex animate-pulse items-center justify-center gap-1.5 rounded-lg border border-border/60 bg-muted/60 text-xs text-muted-foreground',
          compact ? 'h-16 w-28' : 'h-28 w-44'
        )}
      >
        <ImageIcon className="size-3.5" />
        <span>加载图片…</span>
      </div>
    )
  }

  if (error || !asset) {
    return (
      <div className="inline-flex max-w-full flex-wrap items-center gap-2 rounded-lg border border-border/70 bg-muted/45 px-2.5 py-2 text-xs text-muted-foreground">
        <ImageOff className="size-3.5 shrink-0" />
        <span className="break-words">{error || '图片无法加载'}</span>
        <Button
          type="button"
          size="xs"
          variant="outline"
          className="h-6 px-2 text-2xs"
          onClick={() => setAttempt((count) => count + 1)}
        >
          <RefreshCw className="size-3" />
          重试
        </Button>
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={() => onPreview(asset.dataUrl)}
      aria-label="放大查看聊天图片"
      className="block cursor-zoom-in overflow-hidden rounded-lg border border-border/60 bg-background/60 transition-opacity hover:opacity-95 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <img
        src={asset.dataUrl}
        alt="聊天图片"
        loading="lazy"
        className={cn('block max-w-full object-contain', compact ? 'max-h-24' : 'max-h-60')}
      />
    </button>
  )
}
