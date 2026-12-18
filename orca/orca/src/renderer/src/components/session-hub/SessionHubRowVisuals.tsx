import { memo } from 'react'
import { ChevronLeft, ChevronRight, Loader2, Plus, UsersRound } from 'lucide-react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { BotAvatar } from '@/components/bots/BotAvatar'
import { WorkerStateIcon } from '@/components/bots/BotChatTreeWorkerRow'
import StatusIndicator from '@/components/sidebar/workspace-card/surface/StatusIndicator'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { formatShortTimeAgo } from '@/lib/time-format/short-time-ago'
import type { LightweightAgent } from '../../../../shared/agent-session/lightweight-agents'
import type { Bot } from '../../../../shared/bot-types'
import { resolveBotAvatarAccent } from '../../../../shared/bots/bot-avatar-accent'
import type {
  SessionHubCreateTarget,
  SessionHubExistingSession,
  SessionHubStatusTier,
  SessionHubWorkerItem
} from './session-hub-model'

export function botAvatarAccentStyle(
  bot: Pick<Bot, 'avatar' | 'avatarColor'>
): React.CSSProperties | undefined {
  const accent = resolveBotAvatarAccent(bot)
  if (!accent) {
    return undefined
  }
  return {
    '--bot-accent-light': accent.light,
    '--bot-accent-dark': accent.dark
  } as React.CSSProperties
}

function agentIconId(agent: LightweightAgent): 'codex' | 'claude' | 'antigravity' {
  return agent === 'cfuse' ? 'claude' : agent
}

export function SessionHubStatusIndicator({
  tier,
  kind,
  groupStatus
}: {
  tier: SessionHubStatusTier
  kind: 'bot' | 'agent' | 'group'
  groupStatus?: 'permission' | 'working' | null
}): React.JSX.Element | null {
  if (tier === 'needs_decision') {
    if (kind === 'group' && groupStatus === 'permission') {
      return <StatusIndicator status="permission" showTooltip={false} />
    }
    return <span className="size-2.5 shrink-0 rounded-full bg-agent-question" />
  }
  if (tier === 'done') {
    return <StatusIndicator status="done" showTooltip={false} />
  }
  if (tier === 'running') {
    return <StatusIndicator status="working" showTooltip={false} />
  }
  return null
}

function StatusTierPill({ tier }: { tier: SessionHubStatusTier }): React.JSX.Element | null {
  const t = useTranslate()
  if (tier === 'needs_decision') {
    return (
      <span className="shrink-0 rounded-full bg-agent-question/15 px-1.5 py-0.5 text-3xs font-medium text-agent-question-text">
        {t('sessionHub.status.needsDecision', 'Needs decision')}
      </span>
    )
  }
  if (tier === 'done') {
    return (
      <span className="shrink-0 rounded-full bg-status-success/12 px-1.5 py-0.5 text-3xs font-medium text-status-success">
        {t('sessionHub.status.done', 'Done')}
      </span>
    )
  }
  if (tier === 'running') {
    return (
      <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-3xs font-medium text-muted-foreground">
        {t('sessionHub.status.running', 'Running')}
      </span>
    )
  }
  return null
}

export const SessionHubCreateRow = memo(function SessionHubCreateRow({
  index,
  target,
  selected,
  busy,
  onHover,
  onActivate
}: {
  index: number
  target: SessionHubCreateTarget
  selected: boolean
  busy: boolean
  onHover: (index: number, event: React.MouseEvent) => void
  onActivate: (target: SessionHubCreateTarget) => void
}): React.JSX.Element {
  const t = useTranslate()
  const kindBadge =
    target.kind === 'bot'
      ? t('sessionHub.kind.bot', 'Bot')
      : target.kind === 'agent'
        ? t('sessionHub.kind.agent', 'Agent')
        : t('sessionHub.kind.group', 'Group')
  const botAccentStyle = target.kind === 'bot' ? botAvatarAccentStyle(target.bot) : undefined
  return (
    <div
      role="option"
      aria-selected={selected}
      aria-disabled={target.disabled || undefined}
      data-session-hub-row="create"
      data-session-hub-id={target.id}
      data-session-hub-kind={target.kind}
      data-selected={selected ? 'true' : undefined}
      className={cn(
        'jump-palette-item group flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-lg border border-transparent px-2.5 py-1.5 text-left',
        target.disabled && 'cursor-not-allowed opacity-50'
      )}
      onMouseMove={(event) => onHover(index, event)}
      onClick={() => {
        if (!target.disabled) {
          onActivate(target)
        }
      }}
    >
      <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-muted/60">
        {target.kind === 'bot' ? (
          <BotAvatar bot={target.bot} className="size-6 rounded-md text-2xs" />
        ) : target.kind === 'agent' ? (
          <AgentIcon agent={agentIconId(target.agent)} size={15} />
        ) : (
          <UsersRound className="size-3.5 text-muted-foreground" aria-hidden="true" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span
          data-session-hub-bot-name={target.kind === 'bot' ? '' : undefined}
          style={botAccentStyle}
          className={cn(
            'block truncate text-[13px] font-medium',
            botAccentStyle ? 'bot-avatar-accent-text' : 'text-foreground'
          )}
        >
          {target.label}
        </span>
        {target.subtitle ? (
          <span className="block truncate text-2xs text-muted-foreground">{target.subtitle}</span>
        ) : null}
      </span>
      <span className="shrink-0 rounded-full bg-muted/70 px-1.5 py-0.5 text-3xs text-muted-foreground">
        {kindBadge}
      </span>
      <span
        className={cn(
          'flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground',
          selected || busy ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
        )}
      >
        {busy ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <Plus className="size-3.5" aria-hidden="true" />
        )}
      </span>
    </div>
  )
})

export const SessionHubExistingRow = memo(function SessionHubExistingRow({
  index,
  session,
  selected,
  inspected,
  busy,
  onHover,
  onActivate
}: {
  index: number
  session: SessionHubExistingSession
  selected: boolean
  inspected: boolean
  busy: boolean
  onHover: (index: number, event: React.MouseEvent) => void
  onActivate: (session: SessionHubExistingSession) => void
}): React.JSX.Element {
  const t = useTranslate()
  const kindLabel =
    session.kind === 'bot'
      ? t('sessionHub.kind.bot', 'Bot')
      : session.kind === 'agent'
        ? t('sessionHub.kind.agent', 'Agent')
        : t('sessionHub.kind.group', 'Group')
  const timeLabel = session.lastActiveAt > 0 ? formatShortTimeAgo(session.lastActiveAt) : null
  const hasWorkers = session.kind === 'bot' && session.workerTotal > 0
  const secondaryOwner =
    session.kind === 'group' && session.roomId === session.group.id
      ? t('bots.chats.home', 'Home Chat')
      : session.ownerName
  const botAccentStyle = session.kind === 'bot' ? botAvatarAccentStyle(session.bot) : undefined

  return (
    <div
      role="option"
      aria-selected={selected}
      data-session-hub-row="session"
      data-session-hub-id={session.id}
      data-session-hub-kind={session.kind}
      data-session-hub-tier={session.statusTier}
      data-selected={selected ? 'true' : undefined}
      data-inspected={inspected && !selected ? 'true' : undefined}
      className={cn(
        'jump-palette-item group flex min-h-12 w-full cursor-pointer items-center gap-2.5 rounded-lg border border-transparent px-2.5 py-2 text-left',
        inspected && !selected && 'bg-accent/60 border-border/70'
      )}
      onMouseMove={(event) => onHover(index, event)}
      onClick={() => onActivate(session)}
    >
      <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-muted/60">
        {session.kind === 'bot' ? (
          <BotAvatar bot={session.bot} className="size-6 rounded-md text-2xs" />
        ) : session.kind === 'agent' ? (
          <AgentIcon agent={agentIconId(session.chat.agent)} size={15} />
        ) : (
          <UsersRound className="size-3.5 text-muted-foreground" aria-hidden="true" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span
            className={cn(
              'min-w-0 truncate text-[13px] text-foreground',
              (session.statusTier === 'needs_decision' || session.unread || session.current) &&
                'font-medium'
            )}
          >
            {session.title}
          </span>
          {session.current ? (
            <span className="shrink-0 rounded-full border border-border px-1.5 py-px text-3xs text-muted-foreground">
              {t('sessionHub.current', 'Current')}
            </span>
          ) : null}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-2xs text-muted-foreground">
          <span
            data-session-hub-bot-name={session.kind === 'bot' ? '' : undefined}
            style={botAccentStyle}
            className={cn('truncate', botAccentStyle && 'bot-avatar-accent-text font-medium')}
          >
            {secondaryOwner}
          </span>
          <span aria-hidden="true">·</span>
          <span className="shrink-0">{kindLabel}</span>
          {timeLabel ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="shrink-0 tabular-nums">{timeLabel}</span>
            </>
          ) : null}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        {busy ? (
          <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-hidden="true" />
        ) : (
          <>
            <StatusTierPill tier={session.statusTier} />
            <SessionHubStatusIndicator
              tier={session.statusTier}
              kind={session.kind}
              groupStatus={session.kind === 'group' ? session.groupStatus : undefined}
            />
          </>
        )}
        {hasWorkers ? (
          <span
            data-session-hub-worker-count={session.workerTotal}
            className={cn(
              'inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-3xs font-medium tabular-nums',
              session.waitingWorkerCount > 0
                ? 'bg-agent-question/15 text-agent-question-text'
                : 'bg-muted/80 text-muted-foreground'
            )}
          >
            <ChevronLeft className="size-3" aria-hidden="true" />
            {session.workerTotal}
          </span>
        ) : null}
      </span>
    </div>
  )
})

export const SessionHubWorkerRow = memo(function SessionHubWorkerRow({
  index,
  item,
  selected,
  onHover,
  onActivate
}: {
  index: number
  item: SessionHubWorkerItem
  selected: boolean
  onHover: (index: number, event: React.MouseEvent) => void
  onActivate: (item: SessionHubWorkerItem) => void
}): React.JSX.Element {
  const t = useTranslate()
  const timeLabel = item.sortAt > 0 ? formatShortTimeAgo(item.sortAt) : null
  const stateText =
    item.worker.state === 'needs-you'
      ? t('sessionHub.status.needsDecision', 'Needs decision')
      : item.worker.state === 'done'
        ? t('sessionHub.status.done', 'Done')
        : item.worker.state === 'running' || item.worker.state === 'asking-bot'
          ? t('sessionHub.status.running', 'Running')
          : item.worker.state === 'failed'
            ? t('sessionHub.worker.failed', 'Failed')
            : t('sessionHub.worker.unreachable', 'Unreachable')

  return (
    <div
      role="option"
      aria-selected={selected}
      data-session-hub-row="worker"
      data-session-hub-id={item.id}
      data-session-hub-tier={item.statusTier}
      data-session-hub-worker-state={item.worker.state}
      data-selected={selected ? 'true' : undefined}
      className="jump-palette-item group flex min-h-12 w-full cursor-pointer items-center gap-2.5 rounded-lg border border-transparent px-2.5 py-2 text-left"
      onMouseMove={(event) => onHover(index, event)}
      onClick={() => onActivate(item)}
    >
      <span className="flex size-5 shrink-0 items-center justify-center">
        <WorkerStateIcon state={item.worker.state} />
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            'block truncate text-[13px] text-foreground',
            item.statusTier === 'needs_decision' && 'font-medium'
          )}
        >
          {item.title}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-2xs text-muted-foreground">
          <span
            className={cn(
              'shrink-0',
              item.statusTier === 'needs_decision' && 'text-agent-question-text font-medium',
              item.worker.state === 'failed' && 'text-destructive'
            )}
          >
            {stateText}
          </span>
          {item.worker.branch ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate font-mono">{item.worker.branch}</span>
            </>
          ) : item.worker.agent ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate">{item.worker.agent}</span>
            </>
          ) : null}
          {timeLabel ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="shrink-0 tabular-nums">{timeLabel}</span>
            </>
          ) : null}
        </span>
      </span>
      <ChevronRight
        className={cn(
          'size-3.5 shrink-0 text-muted-foreground',
          selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
        )}
        aria-hidden="true"
      />
    </div>
  )
})
