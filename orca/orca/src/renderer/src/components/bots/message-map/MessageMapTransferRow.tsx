import { Cpu, MessageSquare, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AgentTypeIcon } from '@/components/agent/icons/agent-type-icon'
import { agentTypeToIconAgent } from '../../../../../shared/agent-status/presentation/agent-type-icon-agent'
import { BotNameBadge } from '../BotNameBadge'
import {
  messageMapActorKey,
  type MessageMapActor,
  type MessageMapTransferStatus
} from '../../../../../shared/bots/bot-group-message-map'
import type { MessageMapTreeRow } from '../../../../../shared/bots/message-map-rounds'
import type { MessageMapPicture } from '../../../../../shared/bots/message-map-window'

export function MessageMapActorName({
  actor,
  pictures
}: {
  actor: MessageMapActor
  pictures: Record<string, MessageMapPicture>
}): React.JSX.Element {
  if (actor.kind === 'owner') {
    return <span className="font-medium text-foreground">{actor.name}</span>
  }
  if (actor.kind === 'worker') {
    return (
      <span
        className="message-map-worker-name rounded-md px-2 py-0.5 text-xs font-medium"
        title={actor.workerName}
        data-worker-agent={actor.agent ?? 'unknown'}
      >
        <span className="shrink-0" aria-hidden>
          {agentTypeToIconAgent(actor.agent) ? (
            <AgentTypeIcon agentType={actor.agent} size={14} />
          ) : (
            <Cpu className="size-3.5" />
          )}
        </span>
        <span className="truncate">{actor.workerName}</span>
      </span>
    )
  }
  return (
    <BotNameBadge
      id={actor.environmentId ? `runtime:${actor.environmentId}:${actor.botId}` : actor.botId}
      name={actor.botName}
      color={pictures[messageMapActorKey(actor)]?.nameColor}
    />
  )
}

export function MessageMapActorPicture({
  picture
}: {
  picture: MessageMapPicture | undefined
}): React.JSX.Element {
  return (
    <span className="message-map-small-avatar" aria-hidden>
      {picture?.src ? (
        <img src={picture.src} alt="" draggable={false} />
      ) : (
        (picture?.fallback ?? <UserRound className="size-3.5" />)
      )}
      {picture?.src && picture.outfit ? (
        <img
          alt=""
          src={picture.outfit.src}
          className="message-map-outfit"
          style={{
            left: `${picture.outfit.at[0] / 1.28}%`,
            top: `${picture.outfit.at[1] / 1.28}%`,
            width: `${picture.outfit.at[2] / 1.28}%`,
            height: `${picture.outfit.at[3] / 1.28}%`
          }}
        />
      ) : null}
    </span>
  )
}

export function MessageMapStatusPill({
  status
}: {
  status: MessageMapTransferStatus
}): React.JSX.Element | null {
  switch (status) {
    case 'running':
      return (
        <span className="message-map-status message-map-status-running">
          <span className="message-map-status-dot" aria-hidden />
          进行中
        </span>
      )
    case 'waiting':
      return (
        <span className="message-map-status message-map-status-waiting">
          <span className="message-map-status-dot" aria-hidden />
          等待回复
        </span>
      )
    case 'failed':
      return (
        <span className="message-map-status message-map-status-failed">
          <span className="message-map-status-dot" aria-hidden />
          失败
        </span>
      )
    case 'stopped':
      return <span className="message-map-status message-map-status-stopped">已停止</span>
    case 'completed':
      return null
  }
}

export function MessageMapTransferRow({
  row,
  pictures,
  expanded,
  onToggleExpand,
  onSelectWorker,
  onOpenChat,
  openChatLabel
}: {
  row: MessageMapTreeRow
  pictures: Record<string, MessageMapPicture>
  expanded: boolean
  onToggleExpand: () => void
  onSelectWorker?: (dispatchId: string) => void
  onOpenChat?: () => void
  openChatLabel: string
}): React.JSX.Element {
  const { transfer } = row
  const initial = transfer.from.kind === 'owner' && transfer.kind === 'message'
  const actor = initial ? transfer.to : transfer.from
  const prefix =
    row.guides
      .slice(-8)
      .map((continuing) => (continuing ? '│  ' : '   '))
      .join('') + (row.last ? '└→ ' : '├→ ')
  const workerDispatchId =
    transfer.dispatchId ??
    (transfer.from.kind === 'worker'
      ? transfer.from.dispatchId
      : transfer.to.kind === 'worker'
        ? transfer.to.dispatchId
        : undefined)
  const previewText = transfer.unavailable
    ? '历史正文未保留'
    : transfer.subject && transfer.kind === 'dispatch'
      ? `${transfer.subject} — ${transfer.text}`
      : transfer.text

  return (
    <div
      data-map-transfer={transfer.id}
      data-map-transfer-kind={transfer.kind}
      className="message-map-tree-item"
    >
      <Button
        variant="ghost"
        data-message-map-tree-row=""
        aria-expanded={expanded}
        onClick={onToggleExpand}
      >
        <span className="message-map-branches" aria-hidden>
          {prefix}
        </span>
        {actor.kind !== 'worker' ? (
          <MessageMapActorPicture picture={pictures[messageMapActorKey(actor)]} />
        ) : null}
        <span className="shrink-0 font-medium">
          {initial ? '发给 ' : ''}
          <MessageMapActorName actor={actor} pictures={pictures} />
        </span>
        {initial ? null : (
          <>
            <span className="shrink-0 text-muted-foreground">
              → <MessageMapActorName actor={transfer.to} pictures={pictures} />
            </span>
            {transfer.badge ? <span className="message-map-badge">{transfer.badge}</span> : null}
            {transfer.status ? <MessageMapStatusPill status={transfer.status} /> : null}
            <span className="min-w-0 flex-1 truncate text-left text-muted-foreground">
              {previewText}
            </span>
          </>
        )}
        {initial && transfer.badge ? (
          <span className="message-map-badge">{transfer.badge}</span>
        ) : null}
        <span className="ml-auto shrink-0 text-2xs text-muted-foreground tabular-nums">
          {transfer.at === null ? '时间未记录' : new Date(transfer.at).toLocaleTimeString()}
        </span>
      </Button>
      {expanded ? (
        <div
          className="message-map-expanded"
          style={{ marginLeft: Math.min(row.depth + 1, 9) * 18 }}
        >
          <div className="mb-1.5 flex flex-wrap items-center gap-2 text-2xs text-muted-foreground">
            <span>
              <MessageMapActorName actor={transfer.from} pictures={pictures} /> →{' '}
              <MessageMapActorName actor={transfer.to} pictures={pictures} />
              {transfer.truncated ? ' · 历史正文仅保留部分' : ''}
            </span>
            {transfer.badge ? <span className="message-map-badge">{transfer.badge}</span> : null}
            {transfer.status ? <MessageMapStatusPill status={transfer.status} /> : null}
          </div>
          {transfer.subject ? (
            <p className="mb-1 text-xs font-medium text-foreground">{transfer.subject}</p>
          ) : null}
          <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground">
            {transfer.unavailable ? '这次转交的历史正文未保留。' : transfer.text}
          </p>
          {(workerDispatchId && onSelectWorker) || onOpenChat ? (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {workerDispatchId && onSelectWorker ? (
                <Button
                  type="button"
                  variant="outline"
                  size="xs-compact"
                  data-map-open-worker={workerDispatchId}
                  onClick={() => onSelectWorker(workerDispatchId)}
                >
                  <Cpu className="size-3" />
                  查看 Worker 会话
                </Button>
              ) : null}
              {onOpenChat ? (
                <Button type="button" variant="ghost-muted" size="xs-compact" onClick={onOpenChat}>
                  <MessageSquare className="size-3" />
                  {openChatLabel}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
