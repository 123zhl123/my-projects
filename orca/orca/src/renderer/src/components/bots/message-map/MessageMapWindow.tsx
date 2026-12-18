import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Map, RefreshCw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { messageMapRounds } from '../../../../../shared/bots/message-map-rounds'
import type { MessageMapWindowSnapshot } from '../../../../../shared/bots/message-map-window'
import { MessageMapTransferRow } from './MessageMapTransferRow'
import './message-map.css'

export default function MessageMapWindow({
  snapshot,
  onEarlier,
  onClose,
  onRefresh,
  onOpenChat,
  onSelectWorker
}: {
  snapshot: MessageMapWindowSnapshot | null
  onEarlier: () => void
  onClose: () => void
  onRefresh?: () => void
  onOpenChat?: () => void
  onSelectWorker?: (dispatchId: string) => void
}): React.JSX.Element {
  const scope = snapshot?.scope ?? 'group'
  const isPrivate = scope === 'private'
  const rounds = useMemo(() => messageMapRounds(snapshot?.transfers ?? []), [snapshot?.transfers])
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set())
  const [expanded, setExpanded] = useState<string | null>(null)
  const toggle = (id: string) =>
    setFolded((current) => {
      const next = new Set(current)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })

  return (
    <div
      className="message-map-window"
      data-message-map-window=""
      data-message-map-scope={scope}
      data-message-map-key={snapshot?.key ?? ''}
    >
      <header className="message-map-header" data-message-map-drag="">
        <span className="message-map-header-icon" aria-hidden>
          <Map className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-sm font-medium text-foreground">消息地图</h1>
          <p className="truncate text-2xs text-muted-foreground">
            {snapshot?.title ?? '正在读取会话'}
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-border/80 bg-muted/60 px-2 py-0.5 text-2xs text-muted-foreground tabular-nums">
          {rounds.length} 轮 · {snapshot?.transfers.length ?? 0} 条链路
        </span>
        <div className="flex shrink-0 items-center gap-1">
          {isPrivate && onRefresh ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="刷新消息地图"
              title="刷新"
              data-message-map-refresh=""
              onClick={onRefresh}
            >
              <RefreshCw className={`size-3.5 ${snapshot?.loading ? 'animate-spin' : ''}`} />
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="关闭消息地图"
            title="关闭"
            data-message-map-close=""
            onClick={onClose}
          >
            <X className="size-4" />
          </Button>
        </div>
      </header>
      {snapshot?.error ? (
        <p role="alert" className="px-4 py-2 text-xs text-destructive">
          {snapshot.error}
        </p>
      ) : null}
      <main className="message-map-tree scrollbar-sleek" data-message-map-tree="">
        {!snapshot || (snapshot.loading && snapshot.transfers.length === 0) ? (
          <div className="message-map-empty">
            <p className="text-sm text-muted-foreground">正在读取消息地图…</p>
          </div>
        ) : !rounds.length ? (
          <div className="message-map-empty" data-message-map-empty="">
            <div className="message-map-empty-icon" aria-hidden>
              <Map className="size-5 text-muted-foreground" />
            </div>
            <p className="text-sm font-medium text-foreground">
              {isPrivate ? '当前会话暂无 Worker 编排记录' : '本话题还没有可展示的消息传递'}
            </p>
            {isPrivate ? (
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
                仅记录本会话中触发了 Worker 派发或追问的协作消息，以及 Worker
                回传与结果汇报；普通闲聊与直接进入 Worker 的聊天不会出现在消息地图中。
              </p>
            ) : null}
          </div>
        ) : (
          <div className="message-map-rounds-column">
            {rounds.map((round, roundIndex) => (
              <section key={round.id} className="message-map-round" data-map-round={round.id}>
                <Button
                  variant="ghost"
                  data-message-map-question=""
                  aria-expanded={!folded.has(round.id)}
                  onClick={() => toggle(round.id)}
                >
                  {folded.has(round.id) ? (
                    <ChevronRight className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                  )}
                  <span className="shrink-0 font-medium text-foreground">
                    {round.question ? '我：' : '编排任务：'}
                  </span>
                  <span className="line-clamp-2 min-w-0 flex-1 text-left font-normal text-foreground">
                    {round.question?.text ?? '本轮由 Worker 派发记录直接开始'}
                  </span>
                  <span className="self-start shrink-0 text-2xs font-normal text-muted-foreground tabular-nums">
                    {round.question?.at
                      ? new Date(round.question.at).toLocaleTimeString()
                      : `第 ${roundIndex + 1} 轮`}
                  </span>
                </Button>
                {folded.has(round.id)
                  ? null
                  : round.rows.map((row) => (
                      <MessageMapTransferRow
                        key={row.transfer.id}
                        row={row}
                        pictures={snapshot.pictures}
                        expanded={expanded === row.transfer.id}
                        onToggleExpand={() =>
                          setExpanded((current) =>
                            current === row.transfer.id ? null : row.transfer.id
                          )
                        }
                        onSelectWorker={isPrivate ? onSelectWorker : undefined}
                        onOpenChat={isPrivate ? onOpenChat : undefined}
                        openChatLabel="返回主聊天"
                      />
                    ))}
              </section>
            ))}
          </div>
        )}
      </main>
      <footer className="message-map-footer">
        <span className="text-2xs text-muted-foreground">
          {isPrivate
            ? '仅记录本会话的 Worker 派发与回报链路 · 实时更新 · 点击行展开详情'
            : '按用户消息分轮 · 实时更新 · 点击行展开原文'}
        </span>
        {snapshot?.hasEarlier ? (
          <Button variant="ghost" size="sm" disabled={snapshot.loading} onClick={onEarlier}>
            {snapshot.loading ? '读取中…' : '加载更早消息'}
          </Button>
        ) : null}
      </footer>
    </div>
  )
}
