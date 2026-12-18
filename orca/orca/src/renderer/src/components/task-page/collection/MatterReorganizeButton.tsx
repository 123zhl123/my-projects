import { useMemo } from 'react'
import { Copy, Loader2, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card'
import { buildMatterReorganizePrompt } from '../../../../../shared/work-items/matter-collection-prompts'
import type {
  CollectedMatter,
  MatterCollectionConfig
} from '../../../../../shared/work-items/matter-collection-types'

export function MatterReorganizeButton({
  item,
  config,
  busy,
  editing,
  reorganizing,
  onReorganize
}: {
  item: CollectedMatter
  config?: MatterCollectionConfig
  busy: boolean
  editing: boolean
  reorganizing: boolean
  onReorganize: () => void
}): React.JSX.Element {
  const fullPrompt = useMemo(
    () =>
      buildMatterReorganizePrompt(config?.identity ?? '', item, {
        prettyJson: true,
        profile: config?.profile
      }),
    [config?.identity, config?.profile, item]
  )

  const handleCopyPrompt = (): void => {
    void window.api.ui.writeClipboardText(fullPrompt).then(
      () => {
        toast.success('整理事项 Prompt 已复制')
      },
      () => {
        toast.error('复制 Prompt 失败')
      }
    )
  }

  return (
    <HoverCard openDelay={260} closeDelay={220}>
      <HoverCardTrigger asChild>
        <span className="inline-flex">
          <Button
            size="sm"
            variant="outline"
            disabled={busy || editing || item.sources.length === 0}
            onClick={onReorganize}
          >
            {reorganizing ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Sparkles className="size-3.5" />
            )}
            {reorganizing ? '整理中…' : '重新整理'}
          </Button>
        </span>
      </HoverCardTrigger>
      <HoverCardContent
        align="end"
        side="bottom"
        sideOffset={6}
        className="w-[min(540px,calc(100vw-2rem))] overflow-hidden p-0"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border/80 bg-muted/45 px-3.5 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-xs font-semibold text-foreground">
              重新整理完整 Prompt
            </span>
            <span className="shrink-0 rounded-full bg-background/80 px-1.5 py-0.5 text-2xs tabular-nums text-muted-foreground">
              {item.sources.length} 条消息
            </span>
          </div>
          <Button
            type="button"
            size="xs"
            variant="ghost"
            className="h-6 shrink-0 px-2 text-2xs text-muted-foreground hover:text-foreground"
            onClick={handleCopyPrompt}
          >
            <Copy className="size-3" />
            复制
          </Button>
        </div>
        <div
          className="scrollbar-sleek max-h-[360px] overflow-y-auto overscroll-contain px-3.5 py-3 select-text"
          aria-label="重新整理完整 Prompt 内容"
        >
          <pre className="m-0 font-mono text-[11.5px] leading-[1.6] whitespace-pre-wrap break-words text-foreground/90">
            {fullPrompt}
          </pre>
        </div>
      </HoverCardContent>
    </HoverCard>
  )
}
