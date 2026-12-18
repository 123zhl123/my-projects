import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { useState } from 'react'
import { Plus, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { callBotRpc } from '@/lib/bot-hosts'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import type { BotGroupConsensus } from '../../../../shared/bots/bot-group-schema'

export type ConsensusDraft = { text: string; operationId?: string; note?: BotGroupConsensus }

export function BotGroupConsensusEditor({
  group,
  draft,
  onClose
}: {
  group: BotGroup
  draft: ConsensusDraft
  onClose: () => void
}): React.JSX.Element {
  const [text, setText] = useState(draft.text)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = async (): Promise<void> => {
    if (saving || !text.trim()) {
      return
    }
    setSaving(true)
    setError(null)
    try {
      await callBotRpc(
        group,
        draft.note ? 'bots.groups.consensus.update' : 'bots.groups.consensus.add',
        {
          groupId: group.id,
          text: text.trim(),
          ...(draft.note
            ? { id: draft.note.id, updatedAt: draft.note.updatedAt }
            : draft.operationId
              ? { source: { operationId: draft.operationId } }
              : {})
        }
      )
      onClose()
    } catch (error) {
      setError(String(error))
    } finally {
      setSaving(false)
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) {
          onClose()
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{draft.note ? '编辑群共识' : '记入共识'}</DialogTitle>
          <DialogDescription>
            记录本群已确认、后续仍要遵守的决定与约束。保存后用于群成员后续执行。
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
          className="space-y-4"
        >
          <label className="block space-y-2 text-sm">
            <span>共识内容</span>
            <Textarea
              autoFocus
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={2000}
              required
              rows={6}
            />
          </label>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>
              取消
            </Button>
            <Button type="submit" disabled={saving || !text.trim()}>
              {saving ? '保存中…' : '保存共识'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function BotGroupConsensusPanel({
  group,
  members,
  onAdd,
  onEdit,
  embedded = false
}: {
  group: BotGroup
  members: { id: string; name: string }[]
  onAdd: () => void
  onEdit: (note: BotGroupConsensus) => void
  embedded?: boolean
}): React.JSX.Element {
  const [busy, setBusy] = useState<string | null>(null)
  const [showRetired, setShowRetired] = useState(false)
  const notes = group.consensus ?? []
  const change = async (id: string, work: () => Promise<unknown>): Promise<void> => {
    setBusy(id)
    try {
      await work()
    } catch (error) {
      toast.error(String(error))
    } finally {
      setBusy(null)
    }
  }
  return (
    <aside
      data-group-consensus
      className={
        embedded
          ? 'w-full shrink-0 border-y border-border py-4'
          : 'scrollbar-sleek w-64 shrink-0 overflow-y-auto border-l border-border bg-background p-4 max-md:w-52'
      }
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">本群共识与约束</h2>
        <Button variant="ghost" size="icon-xs" aria-label="添加群共识" onClick={onAdd}>
          <Plus className="size-4" />
        </Button>
      </div>
      <div className="space-y-1">
        {notes
          .filter((note) => showRetired || !note.retired)
          .map((note) => (
            <article key={note.id} data-consensus-id={note.id} className="min-w-0">
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="flex h-8 w-full min-w-0 items-center rounded-md px-2 text-left text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    aria-label="查看共识全文"
                  >
                    <span className="block min-w-0 flex-1 truncate">
                      {note.text.replace(/\s+/g, ' ')}
                    </span>
                    {note.retired ? (
                      <span className="ml-2 shrink-0 text-xs text-muted-foreground">已停用</span>
                    ) : null}
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-80 space-y-3" align="end">
                  <p className="whitespace-pre-wrap break-words text-sm">{note.text}</p>
                  <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                    <span>{note.retired ? '已停止沿用' : '当前生效'}</span>
                    {note.source ? <span>· 来自 Bot 回复</span> : null}
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="编辑群共识"
                      onClick={() => onEdit(note)}
                    >
                      <Pencil className="size-3" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      disabled={busy !== null}
                      onClick={() =>
                        void change(note.id, () =>
                          callBotRpc(group, 'bots.groups.consensus.update', {
                            groupId: group.id,
                            id: note.id,
                            updatedAt: note.updatedAt,
                            retired: !note.retired
                          })
                        )
                      }
                    >
                      {note.retired ? '重新启用' : '停止沿用'}
                    </Button>
                  </div>
                </PopoverContent>
              </Popover>
            </article>
          ))}
      </div>
      {notes.length === 0 ? (
        <p className="text-sm text-muted-foreground">将已确认的分工、范围或验收条件添加到这里。</p>
      ) : null}
      {notes.some((note) => note.retired) ? (
        <Button
          variant="ghost"
          size="sm"
          className="mt-3"
          onClick={() => setShowRetired(!showRetired)}
        >
          {showRetired ? '隐藏停用共识' : '查看停用共识'}
        </Button>
      ) : null}
      <div className="mt-3 space-y-2 border-t border-border pt-3">
        <label id={`manager-label-${group.id}`} className="text-xs font-medium">
          项目管理 Bot
        </label>
        <Select
          value={group.managerBotId ?? 'none'}
          disabled={busy !== null}
          onValueChange={(value) =>
            void change('manager', () =>
              callBotRpc(group, 'bots.groups.update', {
                groupId: group.id,
                revision: group.revision,
                managerBotId: value === 'none' ? null : value
              })
            )
          }
        >
          <SelectTrigger aria-labelledby={`manager-label-${group.id}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">未指定</SelectItem>
            {members.map((bot) => (
              <SelectItem key={bot.id} value={bot.id}>
                {bot.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </aside>
  )
}
