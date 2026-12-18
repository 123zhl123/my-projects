import { useCallback, useState } from 'react'
import { AlertCircle, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import CommentMarkdown from '@/components/comment-markdown/CommentMarkdown'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { Textarea } from '@/components/ui/textarea'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { cn } from '@/lib/class-names'
import {
  formatMatterCollectionModelLabel,
  type CollectedMatter,
  type MatterCategory,
  type MatterCollectionConfig,
  type MatterEditProposal,
  type MatterEditTurn,
  type MatterEvidence,
  type MatterLinkedSession
} from '../../../../../shared/work-items/matter-collection-types'
import { resolveMatterDetailParts, summarizeMatterSources } from './matter-display-formatting'
import { MatterAgentRevisionPanel } from './MatterAgentRevisionPanel'
import { MatterDetailHeader } from './MatterDetailHeader'
import { MatterEvidenceList } from './MatterEvidenceList'
import { MatterLinkedSessionsSection } from './MatterLinkedSessionsSection'
import { MatterTodoStatus } from './MatterTodoStatus'
import { useMatterMarkdownExtension } from './matter-markdown-extension'

function isPrimaryModifier(event: React.KeyboardEvent): boolean {
  const isMac = navigator.userAgent.includes('Mac')
  return isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
}

export function MatterDetail({
  item,
  config,
  onChanged
}: {
  item: CollectedMatter
  config?: MatterCollectionConfig
  onChanged: () => void
}): React.JSX.Element {
  const [editing, setEditing] = useState(false)
  const [draftTitle, setDraftTitle] = useState(item.title ?? '')
  const [draft, setDraft] = useState(item.content)
  const [draftRevision, setDraftRevision] = useState(item.revision)
  const [instruction, setInstruction] = useState('')
  const [history, setHistory] = useState<MatterEditTurn[]>([])
  const [proposal, setProposal] = useState<MatterEditProposal | null>(null)
  const [busy, setBusy] = useState(false)
  const [reorganizing, setReorganizing] = useState(false)
  const [error, setError] = useState('')

  const isMac = typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac')
  const modKey = isMac ? '⌘' : 'Ctrl'
  const parsed = resolveMatterDetailParts(item)
  const summary = summarizeMatterSources(item.sources)

  const run = async (action: () => Promise<void>): Promise<void> => {
    if (busy) {
      return
    }
    setBusy(true)
    setError('')
    try {
      await action()
      onChanged()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '修改失败')
    } finally {
      setBusy(false)
    }
  }

  const update = (
    patch: {
      title?: string
      content?: string
      category?: MatterCategory
      people?: string[]
      status?: 'pending' | 'confirmed'
      deleted?: boolean
      appendLinkedSession?: MatterLinkedSession
    },
    revision = item.revision
  ) => window.api.matterCollection.update({ id: item.id, revision, ...patch })

  const handleSaveEdit = (): void => {
    if (busy || !draft.trim() || draftRevision !== item.revision) {
      return
    }
    void run(async () => {
      const nextTitle = draftTitle.trim()
      await update(
        {
          ...(nextTitle ? { title: nextTitle } : {}),
          content: draft.trim()
        },
        draftRevision
      )
      setEditing(false)
    })
  }

  const handleReorganize = (): void => {
    if (busy || editing || item.sources.length === 0) {
      return
    }
    setReorganizing(true)
    void run(async () => {
      try {
        await window.api.matterCollection.reorganize({
          id: item.id,
          revision: item.revision
        })
        setProposal(null)
        setHistory([])
        toast.success('邮件已重新整理')
      } finally {
        setReorganizing(false)
      }
    })
  }

  const handleSuggestEdit = (): void => {
    const text = instruction.trim()
    if (busy || editing || !text) {
      return
    }
    void run(async () => {
      const result = await window.api.matterCollection.suggestEdit({
        id: item.id,
        revision: item.revision,
        instruction: text,
        history: history.slice(-18)
      })
      setHistory((previous) => [
        ...previous,
        { role: 'user', content: text },
        { role: 'assistant', content: result.reply }
      ])
      setProposal(result)
      setInstruction('')
    })
  }

  const handleCopySource = (source: MatterEvidence): void => {
    void run(async () => {
      await window.api.ui.writeClipboardText(
        `会话：${source.conversationName}\n发送人：${source.senderName}\n时间：${new Date(source.sentAt).toLocaleString('zh-CN')}\n会话ID：${source.conversationId}\n消息ID：${source.messageId}\n\n${source.excerpt}`
      )
      toast.success('来源信息已复制')
    })
  }

  const handleDispatchedSession = async (link: MatterLinkedSession): Promise<void> => {
    await update({ appendLinkedSession: link })
    onChanged()
  }

  const handleMarkdownLinkClick = useCallback(
    (event: React.MouseEvent<HTMLElement>, href: string | undefined): void => {
      if (!href) {
        return
      }
      openAppHttpLink(href, { event })
    },
    []
  )

  const bodyMarkdownExtension = useMatterMarkdownExtension(item, config, handleMarkdownLinkClick)
  const proposalMarkdownExtension = useMatterMarkdownExtension(
    item,
    config,
    handleMarkdownLinkClick,
    proposal?.people
  )

  return (
    <article
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background"
      aria-label="邮件详情"
    >
      <MatterDetailHeader
        item={item}
        config={config}
        conversationLabel={summary.conversationLabel}
        busy={busy}
        editing={editing}
        reorganizing={reorganizing}
        onConfirm={() =>
          void run(async () => {
            await update({ status: 'confirmed' })
          })
        }
        onChangeCategory={(category) =>
          void run(async () => {
            await update({ category })
          })
        }
        onDispatched={handleDispatchedSession}
        onReorganize={handleReorganize}
        onStartEdit={() => {
          setDraftTitle(item.title?.trim() || parsed.headline || '')
          setDraft(item.content)
          setDraftRevision(item.revision)
          setEditing(true)
          setProposal(null)
        }}
        onToggleDelete={() =>
          void run(async () => {
            await update({ deleted: !item.deletedAt })
          })
        }
      />

      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl space-y-6 px-6 py-6 md:px-8">
          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive"
            >
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
              <span className="whitespace-pre-wrap">{error}</span>
            </div>
          ) : null}

          <section aria-label="邮件正文">
            {editing ? (
              <div className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">编辑邮件</span>
                  <span className="inline-flex items-center gap-1.5 text-2xs text-muted-foreground">
                    <span>支持 Markdown</span>
                    <ShortcutKeyCombo keys={[modKey, '↵']} />
                  </span>
                </div>
                <Input
                  aria-label="邮件标题"
                  placeholder="输入简短明确的邮件标题"
                  className="bg-background text-sm font-medium"
                  value={draftTitle}
                  onChange={(event) => setDraftTitle(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.preventDefault()
                      setEditing(false)
                    } else if (event.key === 'Enter' && isPrimaryModifier(event)) {
                      event.preventDefault()
                      handleSaveEdit()
                    }
                  }}
                />
                <Textarea
                  aria-label="邮件正文"
                  rows={10}
                  autoFocus
                  className="min-h-48 resize-y bg-background text-sm leading-relaxed"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.preventDefault()
                      setEditing(false)
                    } else if (event.key === 'Enter' && isPrimaryModifier(event)) {
                      event.preventDefault()
                      handleSaveEdit()
                    }
                  }}
                />
                {draftRevision !== item.revision ? (
                  <p className="rounded-md border border-status-warning-border bg-status-warning-background px-3 py-2 text-xs text-status-warning-text">
                    邮件已有新内容，请重新打开编辑后核对。
                  </p>
                ) : null}
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    disabled={busy || !draft.trim() || draftRevision !== item.revision}
                    onClick={handleSaveEdit}
                  >
                    {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
                    保存修改
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                    取消
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {parsed.headline ? (
                  <h2 className="text-[17px] leading-[1.55] font-semibold tracking-[-0.01em] text-foreground">
                    {parsed.headline}
                  </h2>
                ) : null}
                {parsed.body ? (
                  <CommentMarkdown
                    variant="document"
                    content={parsed.body}
                    singleTildeStrikethrough={false}
                    unknownHtmlAsText
                    extension={bodyMarkdownExtension}
                    onLinkClick={handleMarkdownLinkClick}
                    className={cn(
                      'break-words text-foreground/85 [&_strong]:font-semibold [&_strong]:text-foreground [&>p]:my-3 [&>p:first-child]:mt-0 [&>p:last-child]:mb-0',
                      parsed.headline ? 'text-[14px] leading-[1.75]' : 'text-[15px] leading-[1.75]'
                    )}
                  />
                ) : null}
              </div>
            )}
          </section>

          {item.todo ? <MatterTodoStatus todo={item.todo} /> : null}
          {item.linkedSessions?.length ? (
            <MatterLinkedSessionsSection sessions={item.linkedSessions} />
          ) : null}

          {!item.deletedAt ? (
            <MatterAgentRevisionPanel
              itemRevision={item.revision}
              modelLabel={formatMatterCollectionModelLabel(config)}
              instruction={instruction}
              history={history}
              proposal={proposal}
              busy={busy}
              editing={editing}
              onInstructionChange={setInstruction}
              onSuggest={handleSuggestEdit}
              onApplyProposal={(nextProposal) =>
                void run(async () => {
                  await update(
                    {
                      ...(nextProposal.title ? { title: nextProposal.title } : {}),
                      content: nextProposal.content,
                      ...(nextProposal.category ? { category: nextProposal.category } : {}),
                      ...(nextProposal.people ? { people: nextProposal.people } : {})
                    },
                    nextProposal.revision
                  )
                  setProposal(null)
                  setEditing(false)
                })
              }
              onDiscardProposal={() => setProposal(null)}
              onLinkClick={handleMarkdownLinkClick}
              proposalMarkdownExtension={proposalMarkdownExtension}
            />
          ) : null}

          <MatterEvidenceList
            sources={item.sources}
            config={config}
            showConversationName={summary.conversationCount > 1}
            onCopySource={handleCopySource}
            onOpenSourceUrl={(url) => void openAppHttpLink(url)}
          />
        </div>
      </div>
    </article>
  )
}
