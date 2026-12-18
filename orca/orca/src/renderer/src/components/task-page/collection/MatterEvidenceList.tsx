import { useState } from 'react'
import { ChevronDown, ChevronRight, Copy, ExternalLink, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/class-names'
import type {
  MatterCollectionConfig,
  MatterEvidence
} from '../../../../../shared/work-items/matter-collection-types'
import {
  formatMatterDetailTime,
  formatMatterSourceIdentity,
  isMatterSourceFromMe,
  matterAvatarInitial,
  parseMatterExcerpt,
  parseMatterExcerptSegments
} from './matter-display-formatting'
import { MatterSegmentList } from './MatterEvidenceMedia'

const INITIAL_VISIBLE_SOURCES = 5
const LONG_EXCERPT_CHAR_LIMIT = 240
const LONG_EXCERPT_LINE_LIMIT = 5

const MY_BUBBLE_STYLE = {
  backgroundColor: 'color-mix(in srgb, hsl(210 85% 58%) 18%, var(--background))',
  borderColor: 'color-mix(in srgb, hsl(210 75% 54%) 28%, var(--border))'
} as const

const MY_AVATAR_STYLE = {
  backgroundColor: 'color-mix(in srgb, hsl(210 78% 56%) 30%, var(--background))',
  borderColor: 'color-mix(in srgb, hsl(210 75% 54%) 35%, var(--border))'
} as const

export function MatterEvidenceList({
  sources,
  config,
  showConversationName,
  onCopySource,
  onOpenSourceUrl
}: {
  sources: readonly MatterEvidence[]
  config?: MatterCollectionConfig
  showConversationName: boolean
  onCopySource: (source: MatterEvidence) => void
  onOpenSourceUrl: (url: string) => void
}): React.JSX.Element {
  const [expanded, setExpanded] = useState(true)
  const [showAll, setShowAll] = useState(false)
  const [previewImage, setPreviewImage] = useState<string | null>(null)
  const visibleSources = showAll ? sources : sources.slice(0, INITIAL_VISIBLE_SOURCES)
  const hiddenCount = Math.max(0, sources.length - visibleSources.length)

  return (
    <section aria-label="消息来源">
      <Collapsible open={expanded} onOpenChange={setExpanded}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <CollapsibleTrigger className="group inline-flex cursor-pointer items-center gap-1.5 rounded-md py-1 text-left text-sm font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
            {expanded ? (
              <ChevronDown className="size-4 text-muted-foreground" />
            ) : (
              <ChevronRight className="size-4 text-muted-foreground" />
            )}
            <span>
              {sources.every((source) => source.sourceKind === 'todo')
                ? '原始待办记录'
                : '消息来源'}
            </span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-2xs font-medium tabular-nums text-muted-foreground">
              {sources.length}
            </span>
          </CollapsibleTrigger>
          {expanded && sources.length > INITIAL_VISIBLE_SOURCES ? (
            <Button
              size="xs"
              variant="ghost"
              className="text-muted-foreground"
              onClick={() => setShowAll((value) => !value)}
            >
              {showAll ? `收起至前 ${INITIAL_VISIBLE_SOURCES} 条` : `展开全部 ${sources.length} 条`}
            </Button>
          ) : null}
        </div>

        <CollapsibleContent animation="fade">
          <div className="overflow-hidden rounded-xl border border-border bg-[color-mix(in_srgb,var(--muted)_34%,var(--background))]">
            <div className="space-y-4 p-4">
              {visibleSources.map((source) => (
                <MatterEvidenceBubble
                  key={source.key}
                  source={source}
                  isMe={source.sourceKind !== 'todo' && isMatterSourceFromMe(source, config)}
                  showConversationName={showConversationName}
                  onCopy={() => onCopySource(source)}
                  onOpenUrl={source.url ? () => onOpenSourceUrl(source.url!) : undefined}
                  onPreviewImage={setPreviewImage}
                />
              ))}
            </div>
            {hiddenCount > 0 ? (
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="flex w-full cursor-pointer items-center justify-center border-t border-border/80 bg-background/60 py-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                展开其余 {hiddenCount} 条消息来源
              </button>
            ) : null}
          </div>
        </CollapsibleContent>
      </Collapsible>

      <Dialog
        open={previewImage !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewImage(null)
          }
        }}
      >
        <DialogContent
          surface="media"
          showCloseButton={false}
          className="flex items-center justify-center p-6"
          onClick={() => setPreviewImage(null)}
        >
          <DialogTitle className="sr-only">聊天图片预览</DialogTitle>
          <DialogDescription className="sr-only">点击空白处或按 ESC 关闭图片预览</DialogDescription>
          {previewImage ? (
            <div
              className="relative flex max-h-[90dvh] max-w-[92vw] items-center justify-center"
              onClick={(event) => event.stopPropagation()}
            >
              <img
                src={previewImage}
                alt="聊天图片大图预览"
                className="max-h-[88dvh] max-w-[90vw] rounded-lg object-contain shadow-2xl"
              />
              <Button
                type="button"
                size="icon-sm"
                variant="secondary"
                aria-label="关闭图片预览"
                className="absolute -top-3 -right-3 rounded-full shadow-md"
                onClick={() => setPreviewImage(null)}
              >
                <X className="size-4" />
              </Button>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  )
}

function MatterEvidenceBubble({
  source,
  isMe,
  showConversationName,
  onCopy,
  onOpenUrl,
  onPreviewImage
}: {
  source: MatterEvidence
  isMe: boolean
  showConversationName: boolean
  onCopy: () => void
  onOpenUrl?: () => void
  onPreviewImage: (dataUrl: string) => void
}): React.JSX.Element {
  const [expanded, setExpanded] = useState(false)
  const identity = formatMatterSourceIdentity(source.conversationName, source.senderName)
  const displaySender = source.senderName.trim() || identity.primary
  const showConversation =
    showConversationName &&
    source.conversationName.trim().length > 0 &&
    source.conversationName.trim().toLocaleLowerCase() !== displaySender.toLocaleLowerCase()
  const parsedExcerpt =
    source.sourceKind === 'todo'
      ? { body: source.excerpt, quoted: null }
      : parseMatterExcerpt(source.excerpt)
  const bodySegments =
    source.sourceKind === 'todo'
      ? [{ kind: 'text' as const, text: source.excerpt }]
      : parseMatterExcerptSegments(parsedExcerpt.body, source.attachments)
  const quotedSegments = parsedExcerpt.quoted
    ? parseMatterExcerptSegments(parsedExcerpt.quoted.text)
    : []
  const plainTextLength = bodySegments.reduce(
    (sum, segment) => sum + (segment.kind === 'text' ? segment.text.length : 0),
    0
  )
  const plainLineCount = bodySegments.reduce(
    (sum, segment) => sum + (segment.kind === 'text' ? segment.text.split('\n').length : 0),
    0
  )
  const isLong =
    plainTextLength > LONG_EXCERPT_CHAR_LIMIT || plainLineCount > LONG_EXCERPT_LINE_LIMIT

  return (
    <div className={cn('group flex items-start gap-2.5', isMe && 'flex-row-reverse')}>
      <span
        className={cn(
          'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium',
          isMe ? 'text-foreground' : 'border-border/80 bg-background text-foreground/80 shadow-2xs'
        )}
        style={isMe ? MY_AVATAR_STYLE : undefined}
        aria-hidden="true"
      >
        {matterAvatarInitial(displaySender)}
      </span>

      <div className={cn('flex min-w-0 max-w-[84%] flex-col', isMe ? 'items-end' : 'items-start')}>
        <div
          className={cn(
            'mb-1 flex max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 px-0.5 text-2xs text-muted-foreground',
            isMe && 'flex-row-reverse'
          )}
        >
          <span className="truncate text-xs font-medium text-foreground/85">{displaySender}</span>
          {showConversation ? (
            <span className="truncate rounded bg-background/80 px-1.5 py-0.5 text-2xs text-muted-foreground">
              {source.conversationName}
            </span>
          ) : null}
          <span
            className="shrink-0 tabular-nums"
            title={new Date(source.sentAt).toLocaleString('zh-CN')}
          >
            {formatMatterDetailTime(source.sentAt)}
          </span>
        </div>

        <div className={cn('flex max-w-full items-end gap-1.5', isMe && 'flex-row-reverse')}>
          <div
            className={cn(
              'min-w-0 max-w-full space-y-2 border px-3.5 py-2.5 text-[13px] leading-[1.6] text-foreground shadow-2xs',
              isMe
                ? 'rounded-2xl rounded-tr-sm'
                : 'rounded-2xl rounded-tl-sm border-border/80 bg-background'
            )}
            style={isMe ? MY_BUBBLE_STYLE : undefined}
          >
            {bodySegments.length > 0 ? (
              <MatterSegmentList
                segments={bodySegments}
                conversationId={source.conversationId}
                messageId={source.messageId}
                clampText={isLong && !expanded}
                onPreviewImage={onPreviewImage}
              />
            ) : (
              <p className="text-muted-foreground">[空消息]</p>
            )}

            {isLong ? (
              <button
                type="button"
                onClick={() => setExpanded((value) => !value)}
                className="cursor-pointer text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                {expanded ? '收起' : '展开全文'}
              </button>
            ) : null}

            {parsedExcerpt.quoted ? (
              <blockquote
                className={cn(
                  'space-y-1.5 rounded-r-md border-l-2 px-2.5 py-1.5 text-xs leading-relaxed text-muted-foreground',
                  isMe ? 'border-foreground/25 bg-background/55' : 'border-border bg-muted/45'
                )}
              >
                {parsedExcerpt.quoted.sender ? (
                  <span className="block font-medium text-foreground/75">
                    {parsedExcerpt.quoted.sender}
                  </span>
                ) : null}
                <MatterSegmentList
                  segments={
                    quotedSegments.length > 0
                      ? quotedSegments
                      : [{ kind: 'text', text: parsedExcerpt.quoted.text }]
                  }
                  conversationId={source.conversationId}
                  messageId={parsedExcerpt.quoted.messageId ?? source.messageId}
                  compactImages
                  onPreviewImage={onPreviewImage}
                />
              </blockquote>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-0.5 pb-0.5">
            {onOpenUrl ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    aria-label="打开原消息"
                    className="text-muted-foreground opacity-70 transition-opacity hover:opacity-100 can-hover:opacity-0 can-hover:group-hover:opacity-100 can-hover:group-focus-within:opacity-100"
                    onClick={onOpenUrl}
                  >
                    <ExternalLink className="size-3" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={4}>
                  打开原消息
                </TooltipContent>
              </Tooltip>
            ) : null}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  aria-label="复制来源信息"
                  className="text-muted-foreground opacity-70 transition-opacity hover:opacity-100 can-hover:opacity-0 can-hover:group-hover:opacity-100 can-hover:group-focus-within:opacity-100"
                  onClick={onCopy}
                >
                  <Copy className="size-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={4}>
                复制来源信息
              </TooltipContent>
            </Tooltip>
          </div>
        </div>
      </div>
    </div>
  )
}
