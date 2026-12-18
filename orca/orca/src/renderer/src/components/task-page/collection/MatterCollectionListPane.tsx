import { Bot, Check, MessageSquareText, Search, Trash2, X } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/class-names'
import type { CollectedMatter } from '../../../../../shared/work-items/matter-collection-types'
import {
  getMatterCategoryMeta,
  MATTER_CATEGORY_LIST,
  type MatterCategoryFilter
} from './matter-categories'
import {
  formatMatterCompactTime,
  MATTER_SOURCE_BADGE_STYLE,
  resolveMatterTitle,
  summarizeMatterSources
} from './matter-display-formatting'

export type MatterFilter = 'pending' | 'confirmed' | 'deleted'

const FILTER_OPTIONS: readonly (readonly [MatterFilter, string])[] = [
  ['pending', '待确认'],
  ['confirmed', '我的邮件'],
  ['deleted', '已删除']
]

export function MatterCollectionListPane({
  filter,
  counts,
  categoryFilter,
  categoryCounts,
  query,
  items,
  currentId,
  onFilterChange,
  onCategoryFilterChange,
  onQueryChange,
  onSelect
}: {
  filter: MatterFilter
  counts: Record<MatterFilter, number>
  categoryFilter: MatterCategoryFilter
  categoryCounts: Record<MatterCategoryFilter, number>
  query: string
  items: readonly CollectedMatter[]
  currentId: string | null
  onFilterChange: (next: MatterFilter) => void
  onCategoryFilterChange: (next: MatterCategoryFilter) => void
  onQueryChange: (next: string) => void
  onSelect: (id: string) => void
}): React.JSX.Element {
  const listRef = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    listRef.current?.querySelector('[data-current="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [currentId])

  const showCategories = filter === 'pending' || filter === 'confirmed'
  const showUncategorized = categoryCounts.uncategorized > 0 || categoryFilter === 'uncategorized'
  const handleListKeyDown = (event: React.KeyboardEvent<HTMLElement>): void => {
    if (items.length === 0 || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) {
      return
    }
    event.preventDefault()
    const currentIndex = currentId ? items.findIndex((item) => item.id === currentId) : -1
    const nextIndex =
      event.key === 'ArrowDown'
        ? Math.min(items.length - 1, currentIndex + 1)
        : Math.max(0, currentIndex - 1)
    const nextItem = items[nextIndex]
    if (nextItem) {
      onSelect(nextItem.id)
    }
  }

  return (
    <aside
      className="flex max-h-72 min-h-0 flex-col border-b border-border bg-[color-mix(in_srgb,var(--muted)_30%,var(--background))] md:max-h-none md:w-[348px] md:shrink-0 md:border-r md:border-b-0 lg:w-[376px]"
      aria-label="邮件筛选与列表"
    >
      <div className="shrink-0 space-y-2.5 border-b border-border/80 p-3">
        <div
          className="grid grid-cols-3 gap-0.5 rounded-lg bg-muted p-0.5"
          role="group"
          aria-label="邮件状态筛选"
        >
          {FILTER_OPTIONS.map(([value, label]) => {
            const active = filter === value
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                onClick={() => onFilterChange(value)}
                className={cn(
                  'inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 text-xs font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                  active
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <span>{label}</span>
                <span
                  className={cn(
                    'text-2xs tabular-nums',
                    active ? 'text-foreground/75' : 'text-muted-foreground/80'
                  )}
                >
                  {counts[value]}
                </span>
              </button>
            )
          })}
        </div>
        {showCategories ? (
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="邮件分类筛选">
            <button
              type="button"
              aria-pressed={categoryFilter === 'all'}
              onClick={() => onCategoryFilterChange('all')}
              className={cn(
                'inline-flex h-6 cursor-pointer items-center gap-1 rounded-md px-2 text-2xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                categoryFilter === 'all'
                  ? 'bg-foreground text-background'
                  : 'bg-muted/80 text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              <span>全部</span>
              <span className="tabular-nums opacity-75">{categoryCounts.all}</span>
            </button>
            {MATTER_CATEGORY_LIST.map((category) => {
              const active = categoryFilter === category.value
              const count = categoryCounts[category.value]
              return (
                <button
                  key={category.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onCategoryFilterChange(category.value)}
                  className={cn(
                    'inline-flex h-6 cursor-pointer items-center gap-1 rounded-md px-2 text-2xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                    active
                      ? category.activeChipClassName
                      : 'bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  <span>{category.label}</span>
                  {count > 0 ? <span className="tabular-nums opacity-75">{count}</span> : null}
                </button>
              )
            })}
            {showUncategorized ? (
              <button
                type="button"
                aria-pressed={categoryFilter === 'uncategorized'}
                onClick={() => onCategoryFilterChange('uncategorized')}
                className={cn(
                  'inline-flex h-6 cursor-pointer items-center gap-1 rounded-md px-2 text-2xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                  categoryFilter === 'uncategorized'
                    ? 'bg-foreground text-background'
                    : 'bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                <span>未分类</span>
                <span className="tabular-nums opacity-75">{categoryCounts.uncategorized}</span>
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="h-8 bg-background pr-7 pl-8 text-[13px] shadow-none"
            aria-label="搜索邮件"
            placeholder="搜索标题、正文、分类或来源"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
          />
          {query ? (
            <button
              type="button"
              aria-label="清空搜索"
              onClick={() => onQueryChange('')}
              className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {items.length > 0 ? (
        <nav
          ref={listRef}
          className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto divide-y divide-border/60"
          aria-label="邮箱列表"
          onKeyDown={handleListKeyDown}
        >
          {items.map((item) => {
            const active = currentId === item.id
            const title = resolveMatterTitle(item)
            const summary = summarizeMatterSources(item.sources)
            const categoryMeta = getMatterCategoryMeta(item.category)
            const linkedCount = item.linkedSessions?.length ?? 0
            return (
              <button
                type="button"
                key={item.id}
                onClick={() => onSelect(item.id)}
                data-current={active}
                className={cn(
                  'relative block w-full cursor-pointer px-4 py-3 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  active
                    ? 'bg-accent before:absolute before:inset-y-2.5 before:left-0 before:w-[3px] before:rounded-r-full before:bg-foreground'
                    : 'bg-transparent hover:bg-accent/65'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {item.deletedAt ? (
                      <Trash2 className="size-3 shrink-0 text-muted-foreground" />
                    ) : item.status === 'confirmed' ? (
                      <Check className="size-3 shrink-0 text-status-success" />
                    ) : (
                      <span
                        className="size-1.5 shrink-0 rounded-full bg-unread"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className="inline-block max-w-full truncate rounded-md px-2 py-0.5 text-xs font-medium text-foreground"
                      style={MATTER_SOURCE_BADGE_STYLE}
                    >
                      {summary.conversationLabel}
                    </span>
                    {summary.participantLabel ? (
                      <span className="truncate text-xs text-muted-foreground/75">
                        · {summary.participantLabel}
                      </span>
                    ) : null}
                  </div>
                  <span className="shrink-0 text-2xs tabular-nums text-muted-foreground">
                    {formatMatterCompactTime(item.updatedAt)}
                  </span>
                </div>
                <p
                  className={cn(
                    'mt-1.5 line-clamp-2 break-words text-[13px] leading-[1.45]',
                    active || (!item.deletedAt && item.status === 'pending')
                      ? 'font-medium text-foreground'
                      : 'font-normal text-foreground/85'
                  )}
                >
                  {title}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-2xs text-muted-foreground">
                  {categoryMeta ? (
                    <span
                      className={cn(
                        'inline-flex items-center rounded px-1.5 py-0.5 text-3xs font-medium',
                        categoryMeta.badgeClassName
                      )}
                    >
                      {categoryMeta.label}
                    </span>
                  ) : null}
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <MessageSquareText className="size-3" />
                    {item.todo
                      ? `1 条待办 · ${item.todo.isDone ? '已完成' : '未完成'}`
                      : `${item.sources.length} 条消息`}
                  </span>
                  {linkedCount > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-3xs font-medium text-foreground/80 tabular-nums">
                      <Bot className="size-2.5" />
                      {linkedCount} 个会话
                    </span>
                  ) : null}
                </div>
              </button>
            )
          })}
        </nav>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 py-8 text-center">
          <p className="text-xs text-muted-foreground">
            {query || (showCategories && categoryFilter !== 'all')
              ? '没有匹配的邮件'
              : filter === 'pending'
                ? '暂无待确认邮件'
                : filter === 'confirmed'
                  ? '暂无我的邮件'
                  : '暂无已删除邮件'}
          </p>
          {query || (showCategories && categoryFilter !== 'all') ? (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                onQueryChange('')
                onCategoryFilterChange('all')
              }}
            >
              清除筛选
            </Button>
          ) : null}
        </div>
      )}
    </aside>
  )
}
