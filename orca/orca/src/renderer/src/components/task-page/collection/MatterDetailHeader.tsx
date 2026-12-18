import { Check, Pencil, RotateCcw, Send, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { MatterSendToAgentDialog } from './MatterSendToAgentDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { cn } from '@/lib/class-names'
import type {
  CollectedMatter,
  MatterCategory,
  MatterCollectionConfig,
  MatterLinkedSession
} from '../../../../../shared/work-items/matter-collection-types'
import { getMatterCategoryMeta, MATTER_CATEGORY_LIST } from './matter-categories'
import { formatMatterDetailTime, MATTER_SOURCE_BADGE_STYLE } from './matter-display-formatting'
import { MatterReorganizeButton } from './MatterReorganizeButton'

const UNCATEGORIZED_VALUE = '__uncategorized__'

export function MatterDetailHeader({
  item,
  config,
  conversationLabel,
  busy,
  editing,
  reorganizing,
  onConfirm,
  onChangeCategory,
  onDispatched,
  onReorganize,
  onStartEdit,
  onToggleDelete
}: {
  item: CollectedMatter
  config?: MatterCollectionConfig
  conversationLabel: string
  busy: boolean
  editing: boolean
  reorganizing: boolean
  onConfirm: () => void
  onChangeCategory: (category: MatterCategory) => void
  onDispatched: (link: MatterLinkedSession) => Promise<void>
  onReorganize: () => void
  onStartEdit: () => void
  onToggleDelete: () => void
}): React.JSX.Element {
  const [sendDialogOpen, setSendDialogOpen] = useState(false)
  const categoryMeta = getMatterCategoryMeta(item.category)

  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
        {item.deletedAt ? (
          <Badge variant="secondary" className="h-5 gap-1.5 px-2 text-2xs font-medium">
            <Trash2 className="size-3" />
            已删除
          </Badge>
        ) : item.status === 'confirmed' ? (
          <Badge
            variant="outline"
            className="h-5 gap-1 border-status-success-border bg-status-success-background px-2 text-2xs font-medium text-status-success"
          >
            <Check className="size-3" />
            我的邮件
          </Badge>
        ) : (
          <Badge variant="secondary" className="h-5 gap-1.5 px-2 text-2xs font-medium">
            <span className="size-1.5 rounded-full bg-unread" aria-hidden="true" />
            待确认
          </Badge>
        )}

        {!item.deletedAt ? (
          <Select
            value={item.category ?? UNCATEGORIZED_VALUE}
            disabled={busy}
            onValueChange={(value) => {
              if (value !== UNCATEGORIZED_VALUE) {
                onChangeCategory(value as MatterCategory)
              }
            }}
          >
            <SelectTrigger
              size="sm"
              aria-label="修改邮件分类"
              className={cn(
                'h-6 w-auto min-w-[84px] gap-1 border-transparent px-2 text-2xs font-medium shadow-none',
                categoryMeta
                  ? categoryMeta.badgeClassName
                  : 'bg-muted text-muted-foreground hover:text-foreground'
              )}
            >
              <SelectValue placeholder="未分类" />
            </SelectTrigger>
            <SelectContent>
              {!item.category ? (
                <SelectItem value={UNCATEGORIZED_VALUE} disabled>
                  未分类
                </SelectItem>
              ) : null}
              {MATTER_CATEGORY_LIST.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : categoryMeta ? (
          <span
            className={cn(
              'inline-flex h-5 items-center rounded px-2 text-2xs font-medium',
              categoryMeta.badgeClassName
            )}
          >
            {categoryMeta.label}
          </span>
        ) : null}

        <span
          className="inline-block truncate rounded-md px-2 py-0.5 text-xs font-medium text-foreground"
          style={MATTER_SOURCE_BADGE_STYLE}
        >
          {conversationLabel}
        </span>
        <span className="text-border" aria-hidden="true">
          ·
        </span>
        <span
          className="text-muted-foreground tabular-nums"
          title={new Date(item.createdAt).toLocaleString('zh-CN')}
        >
          {formatMatterDetailTime(item.createdAt)}
        </span>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {!item.deletedAt && item.status === 'pending' ? (
          <Button size="sm" disabled={busy} onClick={onConfirm}>
            <Check className="size-3.5" />
            确认归档
          </Button>
        ) : null}
        {!item.deletedAt ? (
          <Button
            size="sm"
            variant={item.status === 'confirmed' ? 'default' : 'outline'}
            disabled={busy || editing}
            onClick={() => setSendDialogOpen(true)}
          >
            <Send className="size-3.5" />
            发送给 Agent
          </Button>
        ) : null}
        {!item.deletedAt ? (
          <MatterReorganizeButton
            item={item}
            config={config}
            busy={busy}
            editing={editing}
            reorganizing={reorganizing}
            onReorganize={onReorganize}
          />
        ) : null}
        {!item.deletedAt ? (
          <Button size="sm" variant="outline" disabled={busy || editing} onClick={onStartEdit}>
            <Pencil className="size-3.5" />
            编辑
          </Button>
        ) : null}
        <Button
          size="sm"
          variant={item.deletedAt ? 'outline' : 'ghost'}
          className={
            item.deletedAt
              ? undefined
              : 'text-muted-foreground hover:bg-destructive/10 hover:text-destructive'
          }
          disabled={busy}
          onClick={onToggleDelete}
        >
          {item.deletedAt ? <RotateCcw className="size-3.5" /> : <Trash2 className="size-3.5" />}
          {item.deletedAt ? '恢复邮件' : '删除'}
        </Button>
      </div>
      <MatterSendToAgentDialog
        open={sendDialogOpen}
        item={item}
        onOpenChange={setSendDialogOpen}
        onDispatched={onDispatched}
      />
    </header>
  )
}
