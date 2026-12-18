import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Inbox, Loader2, Pause, Play, RefreshCw, Settings2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import {
  MATTER_CATEGORIES,
  type CollectedMatter,
  type MatterCollectionSnapshot
} from '../../../../../shared/work-items/matter-collection-types'
import { getMatterCategoryLabel, type MatterCategoryFilter } from './matter-categories'
import { formatMatterClock } from './matter-display-formatting'
import { useMatterListSelection } from './use-matter-list-selection'
import { MatterCollectionListPane, type MatterFilter } from './MatterCollectionListPane'
import { MatterDetail } from './MatterDetail'
import { MatterSourcesPanel } from './MatterSourcesPanel'

const EMPTY_ITEMS: readonly CollectedMatter[] = []

function matchesFilter(item: CollectedMatter, filter: MatterFilter): boolean {
  return filter === 'deleted' ? Boolean(item.deletedAt) : !item.deletedAt && item.status === filter
}

function matchesCategory(item: CollectedMatter, category: MatterCategoryFilter): boolean {
  if (category === 'all') {
    return true
  }
  if (category === 'uncategorized') {
    return !item.category
  }
  return item.category === category
}

export function MatterCollectionPage(): React.JSX.Element {
  const [snapshot, setSnapshot] = useState<MatterCollectionSnapshot | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<MatterFilter>('pending')
  const [categoryFilter, setCategoryFilter] = useState<MatterCategoryFilter>('all')
  const [sourcesOpen, setSourcesOpen] = useState(false)
  const [requesting, setRequesting] = useState(false)
  const [toggling, setToggling] = useState(false)
  const mounted = useRef(true)

  const refresh = useCallback(async () => {
    if (!window.api.matterCollection) {
      setError('邮箱需要在安装并登录 DWS 的桌面工作台中使用')
      return
    }
    try {
      const value = await window.api.matterCollection.snapshot()
      if (mounted.current) {
        setSnapshot(value)
        setError('')
      }
    } catch (failure) {
      if (mounted.current) {
        setError(failure instanceof Error ? failure.message : '读取邮件失败')
      }
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    void refresh()
    const release = window.api.matterCollection?.onChanged(() => void refresh())
    return () => {
      mounted.current = false
      release?.()
    }
  }, [refresh])

  const normalizedQuery = query.trim().toLocaleLowerCase()
  const allItems = snapshot?.items ?? EMPTY_ITEMS

  const counts = useMemo(
    () => ({
      pending: allItems.filter((item) => matchesFilter(item, 'pending')).length,
      confirmed: allItems.filter((item) => matchesFilter(item, 'confirmed')).length,
      deleted: allItems.filter((item) => matchesFilter(item, 'deleted')).length
    }),
    [allItems]
  )

  const statusItems = useMemo(
    () => allItems.filter((item) => matchesFilter(item, filter)),
    [allItems, filter]
  )

  const categoryCounts = useMemo<Record<MatterCategoryFilter, number>>(() => {
    const result: Record<MatterCategoryFilter, number> = {
      all: statusItems.length,
      feature: 0,
      bugfix: 0,
      followup: 0,
      tech_share: 0,
      memo: 0,
      uncategorized: 0
    }
    for (const item of statusItems) {
      if (item.category && MATTER_CATEGORIES.includes(item.category)) {
        result[item.category] += 1
      } else {
        result.uncategorized += 1
      }
    }
    return result
  }, [statusItems])

  const items = useMemo(
    () =>
      statusItems.filter((item) => {
        if (filter !== 'deleted' && !matchesCategory(item, categoryFilter)) {
          return false
        }
        if (!normalizedQuery) {
          return true
        }
        const searchable = `${item.title ?? ''}\n${getMatterCategoryLabel(item.category)}\n${item.content}\n${item.sources
          .map((source) => `${source.conversationName} ${source.senderName} ${source.excerpt}`)
          .join(' ')}`
        return searchable.toLocaleLowerCase().includes(normalizedQuery)
      }),
    [statusItems, filter, categoryFilter, normalizedQuery]
  )

  const [selected, setSelected] = useMatterListSelection(items)
  const current = items.find((item) => item.id === selected) ?? items[0] ?? null
  const isScanning = requesting || Boolean(snapshot?.running)
  const hasSources = Boolean(snapshot?.config.sources.length)
  const showOnboarding = Boolean(snapshot && !hasSources && allItems.length === 0)
  const bannerError = error || snapshot?.error || ''

  const handleScan = async (): Promise<void> => {
    setRequesting(true)
    setError('')
    try {
      await window.api.matterCollection.scan()
      await refresh()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '检测失败')
    } finally {
      setRequesting(false)
    }
  }

  const handleToggleEnabled = async (): Promise<void> => {
    if (!snapshot || toggling) {
      return
    }
    setToggling(true)
    setError('')
    try {
      await window.api.matterCollection.setEnabled(!snapshot.config.enabled)
      await refresh()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '启停失败')
    } finally {
      setToggling(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border px-4 py-2.5 md:px-6">
        <div
          className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-xs"
          aria-live="polite"
        >
          {snapshot ? (
            <>
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                {snapshot.running ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
                    <span>{snapshot.stage || '正在检测…'}</span>
                  </>
                ) : snapshot.config.enabled ? (
                  <>
                    <span
                      className={cn(
                        'size-1.5 shrink-0 rounded-full',
                        snapshot.realtimeStatus === '监听中'
                          ? 'bg-status-success'
                          : 'bg-muted-foreground/60'
                      )}
                      aria-hidden="true"
                    />
                    <span>
                      {snapshot.realtimeStatus === '监听中'
                        ? '自动收集 · 实时监听中'
                        : '自动收集已启用'}
                    </span>
                  </>
                ) : (
                  <>
                    <span
                      className="size-1.5 shrink-0 rounded-full bg-muted-foreground/40"
                      aria-hidden="true"
                    />
                    <span className="text-muted-foreground">自动收集已暂停</span>
                  </>
                )}
              </span>
              <span className="text-border" aria-hidden="true">
                ·
              </span>
              <span className="text-muted-foreground tabular-nums">
                {snapshot.config.sources.length} 个来源
              </span>
              {!snapshot.running &&
                !(snapshot.config.enabled && snapshot.realtimeStatus === '监听中') && (
                  <>
                    <span className="text-border" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-muted-foreground">实时：{snapshot.realtimeStatus}</span>
                  </>
                )}
              {!snapshot.running && snapshot.lastScanAt ? (
                <>
                  <span className="text-border" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    上次 {formatMatterClock(snapshot.lastScanAt)}
                  </span>
                </>
              ) : null}
              {snapshot.config.enabled && snapshot.nextScanAt ? (
                <>
                  <span className="text-border" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    下次 {formatMatterClock(snapshot.nextScanAt)}
                  </span>
                </>
              ) : null}
              {snapshot.pendingMessages > 0 ? (
                <Badge variant="secondary" className="h-5 px-2 text-2xs font-normal tabular-nums">
                  {snapshot.pendingMessages} 条待整理
                </Badge>
              ) : null}
              {snapshot.retryMessages ? (
                <Badge variant="warning" className="h-5 px-2 text-2xs font-normal tabular-nums">
                  {snapshot.retryMessages} 条超时重试中
                </Badge>
              ) : null}
            </>
          ) : (
            <span className="font-medium text-muted-foreground">钉钉个人邮箱</span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button variant="outline" size="sm" onClick={() => setSourcesOpen(true)}>
            <Settings2 className="size-3.5" />
            管理来源
          </Button>
          {hasSources ? (
            <Button
              variant="outline"
              size="sm"
              disabled={toggling}
              onClick={() => void handleToggleEnabled()}
            >
              {snapshot?.config.enabled ? (
                <Pause className="size-3.5" />
              ) : (
                <Play className="size-3.5" />
              )}
              {snapshot?.config.enabled ? '暂停收集' : '启用收集'}
            </Button>
          ) : null}
          <Button size="sm" disabled={isScanning || !hasSources} onClick={() => void handleScan()}>
            {isScanning ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
            立即检测
          </Button>
        </div>
      </div>

      {bannerError ? (
        <div
          role="alert"
          className="flex shrink-0 items-start gap-2 border-b border-destructive/20 bg-destructive/5 px-4 py-2.5 text-xs text-destructive md:px-6"
        >
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <span className="whitespace-pre-wrap">{bannerError}</span>
        </div>
      ) : null}

      {!snapshot && !error ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          读取邮件…
        </div>
      ) : showOnboarding ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <div className="flex size-11 items-center justify-center rounded-xl border border-border bg-muted/50 text-muted-foreground">
            <Inbox className="size-5" />
          </div>
          <div className="space-y-1">
            <h1 className="text-base font-semibold text-foreground">
              从钉钉沉淀个人工作与知识邮箱
            </h1>
            <p className="max-w-md text-sm text-muted-foreground">
              选择群聊和私聊后，自动提取需求、故障、待办、技术分享与信息备忘，支持分类筛选与一键发给
              Agent 执行。
            </p>
          </div>
          <Button className="mt-1" onClick={() => setSourcesOpen(true)}>
            <Settings2 className="size-4" />
            选择检测来源
          </Button>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
          <MatterCollectionListPane
            filter={filter}
            counts={counts}
            categoryFilter={categoryFilter}
            categoryCounts={categoryCounts}
            query={query}
            items={items}
            currentId={current?.id ?? null}
            onFilterChange={(next) => {
              setFilter(next)
              setSelected(null)
            }}
            onCategoryFilterChange={(next) => {
              setCategoryFilter(next)
              setSelected(null)
            }}
            onQueryChange={setQuery}
            onSelect={setSelected}
          />
          {current ? (
            <MatterDetail
              key={current.id}
              item={current}
              config={snapshot?.config}
              onChanged={() => void refresh()}
            />
          ) : (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
              <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-muted/40 text-muted-foreground">
                <Inbox className="size-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">
                  {query || (filter !== 'deleted' && categoryFilter !== 'all')
                    ? '没有匹配的邮件'
                    : filter === 'pending'
                      ? '暂时没有待确认邮件'
                      : filter === 'confirmed'
                        ? '确认后的邮件会归入这里'
                        : '已删除的邮件会保留在这里，可随时恢复'}
                </p>
                {filter === 'pending' && !query && categoryFilter === 'all' ? (
                  <p className="max-w-md text-xs text-muted-foreground">
                    已开启监听的群聊与私聊出现需要跟进的工作或有价值的信息时，会自动整理到这里。
                  </p>
                ) : null}
              </div>
              {query || (filter !== 'deleted' && categoryFilter !== 'all') ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setQuery('')
                    setCategoryFilter('all')
                  }}
                >
                  清除筛选
                </Button>
              ) : filter === 'pending' && hasSources ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isScanning}
                  onClick={() => void handleScan()}
                >
                  {isScanning ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="size-3.5" />
                  )}
                  立即检测
                </Button>
              ) : !hasSources ? (
                <Button variant="outline" size="sm" onClick={() => setSourcesOpen(true)}>
                  <Settings2 className="size-3.5" />
                  选择检测来源
                </Button>
              ) : null}
            </div>
          )}
        </div>
      )}

      {snapshot ? (
        <MatterSourcesPanel
          open={sourcesOpen}
          config={snapshot.config}
          onClose={() => setSourcesOpen(false)}
          onSaved={() => {
            setSourcesOpen(false)
            void refresh()
          }}
        />
      ) : null}
    </div>
  )
}
