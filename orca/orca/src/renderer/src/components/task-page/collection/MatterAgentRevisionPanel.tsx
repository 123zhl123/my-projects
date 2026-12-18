import { Loader2, Send, Sparkles } from 'lucide-react'
import CommentMarkdown, {
  type CommentMarkdownExtension
} from '@/components/comment-markdown/CommentMarkdown'
import type { CommentMarkdownLinkClickHandler } from '@/components/comment-markdown/comment-markdown-element-renderers'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import type {
  MatterEditProposal,
  MatterEditTurn
} from '../../../../../shared/work-items/matter-collection-types'
import { normalizeMatterMarkdown } from './matter-display-formatting'

function isPrimaryModifier(event: React.KeyboardEvent): boolean {
  const isMac = navigator.userAgent.includes('Mac')
  return isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
}

export function MatterAgentRevisionPanel({
  itemRevision,
  modelLabel,
  instruction,
  history,
  proposal,
  busy,
  editing,
  onInstructionChange,
  onSuggest,
  onApplyProposal,
  onDiscardProposal,
  onLinkClick,
  proposalMarkdownExtension
}: {
  itemRevision: number
  modelLabel?: string
  instruction: string
  history: readonly MatterEditTurn[]
  proposal: MatterEditProposal | null
  busy: boolean
  editing: boolean
  onInstructionChange: (value: string) => void
  onSuggest: () => void
  onApplyProposal: (proposal: MatterEditProposal) => void
  onDiscardProposal: () => void
  onLinkClick: CommentMarkdownLinkClickHandler
  proposalMarkdownExtension?: CommentMarkdownExtension
}): React.JSX.Element {
  return (
    <section
      className="space-y-2.5 rounded-xl border border-border bg-[color-mix(in_srgb,var(--muted)_28%,var(--background))] px-3.5 py-3"
      aria-label="Agent 修改事项"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Sparkles className="size-3.5 text-muted-foreground" />
          <span>与 Agent 对话修改</span>
        </div>
        <span className="text-2xs text-muted-foreground">
          {modelLabel
            ? `${modelLabel} · 核对建议后再应用 · 可在管理来源中切换`
            : '核对建议后再应用 · 可在管理来源中切换模型'}
        </span>
      </div>

      {history.length > 0 ? (
        <div className="space-y-2">
          {history.map((turn, index) => (
            <div
              key={index}
              className={cn(
                'rounded-lg px-3 py-2 text-[13px] leading-relaxed',
                turn.role === 'user'
                  ? 'border border-border/80 bg-background text-foreground'
                  : 'bg-muted/70 text-foreground/85'
              )}
            >
              <span className="mb-1 block text-2xs font-medium text-muted-foreground">
                {turn.role === 'user' ? '你' : 'Agent'}
              </span>
              {turn.role === 'assistant' ? (
                <CommentMarkdown
                  variant="document"
                  content={normalizeMatterMarkdown(turn.content)}
                  singleTildeStrikethrough={false}
                  unknownHtmlAsText
                  onLinkClick={onLinkClick}
                  className="text-[13px] leading-relaxed"
                />
              ) : (
                <p className="whitespace-pre-wrap break-words">{turn.content}</p>
              )}
            </div>
          ))}
        </div>
      ) : null}

      {proposal ? (
        <div className="space-y-3 rounded-lg border border-border bg-background p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <Badge variant="secondary" className="h-5 px-2 text-2xs font-medium">
              修改建议
            </Badge>
            {proposal.revision !== itemRevision ? (
              <span className="text-2xs text-status-warning-text">事项已更新，请重新生成建议</span>
            ) : null}
          </div>
          {proposal.title ? (
            <h3 className="text-[15px] leading-snug font-semibold text-foreground">
              {proposal.title}
            </h3>
          ) : null}
          <CommentMarkdown
            variant="document"
            content={normalizeMatterMarkdown(proposal.content)}
            singleTildeStrikethrough={false}
            unknownHtmlAsText
            extension={proposalMarkdownExtension}
            onLinkClick={onLinkClick}
            className="text-[13.5px] leading-[1.7] text-foreground/85 [&_strong]:font-semibold [&_strong]:text-foreground [&>p]:my-2.5 [&>p:first-child]:mt-0 [&>p:last-child]:mb-0"
          />
          <div className="flex items-center gap-2 pt-1">
            <Button
              size="sm"
              disabled={busy || proposal.revision !== itemRevision}
              onClick={() => onApplyProposal(proposal)}
            >
              应用修改
            </Button>
            <Button size="sm" variant="ghost" onClick={onDiscardProposal}>
              放弃
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex items-center gap-2 rounded-lg border border-border bg-background p-1.5 transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/30">
        <textarea
          rows={1}
          aria-label="Agent 修改要求"
          placeholder="描述要如何调整，例如：精简背景，突出我需要跟进的事项…"
          className="min-h-7 flex-1 resize-none bg-transparent px-2 py-1 text-[13px] leading-5 text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
          value={instruction}
          onChange={(event) => onInstructionChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && isPrimaryModifier(event)) {
              event.preventDefault()
              onSuggest()
            }
          }}
          disabled={busy || editing}
        />
        <Button
          size="xs"
          variant={instruction.trim() ? 'default' : 'secondary'}
          className="h-7 shrink-0 px-2.5"
          disabled={busy || editing || !instruction.trim()}
          onClick={onSuggest}
        >
          {busy ? <Loader2 className="size-3 animate-spin" /> : <Send className="size-3" />}
          生成建议
        </Button>
      </div>
    </section>
  )
}
