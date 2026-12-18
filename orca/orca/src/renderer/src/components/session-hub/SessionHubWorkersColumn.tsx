import { memo } from 'react'
import { Bot as BotIcon, Loader2 } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type {
  SessionHubCreateTarget,
  SessionHubExistingSession,
  SessionHubWorkerItem
} from './session-hub-model'
import { botAvatarAccentStyle, SessionHubWorkerRow } from './SessionHubRowVisuals'

export const SessionHubColumnHeader = memo(function SessionHubColumnHeader({
  title,
  count,
  active,
  subtitle,
  subtitleStyle,
  subtitleClassName
}: {
  title: string
  count: number
  active: boolean
  subtitle?: string | null
  subtitleStyle?: React.CSSProperties
  subtitleClassName?: string
}): React.JSX.Element {
  return (
    <div
      className={cn(
        'flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border/70 px-3',
        active ? 'bg-muted/45' : 'bg-muted/15'
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={cn(
            'size-1.5 shrink-0 rounded-full',
            active ? 'bg-foreground' : 'bg-muted-foreground/30'
          )}
          aria-hidden="true"
        />
        <span
          className={cn(
            'shrink-0 text-xs font-semibold',
            active ? 'text-foreground' : 'text-muted-foreground'
          )}
        >
          {title}
        </span>
        {subtitle ? (
          <span className="flex min-w-0 items-center gap-1 text-2xs text-muted-foreground">
            <span aria-hidden="true">·</span>
            <span style={subtitleStyle} className={cn('truncate', subtitleClassName)}>
              {subtitle}
            </span>
          </span>
        ) : null}
      </div>
      <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-3xs font-medium text-muted-foreground tabular-nums">
        {count}
      </span>
    </div>
  )
})

export const SessionHubCreateCategoryLabel = memo(function SessionHubCreateCategoryLabel({
  kind
}: {
  kind: SessionHubCreateTarget['kind']
}): React.JSX.Element {
  const t = useTranslate()
  const label =
    kind === 'bot'
      ? t('sessionHub.createGroup.bots', 'Bots')
      : kind === 'agent'
        ? t('sessionHub.createGroup.agents', 'Agents')
        : t('sessionHub.createGroup.groups', 'Groups')
  return (
    <div
      aria-hidden="true"
      className="px-2.5 pt-2 pb-1 text-3xs font-semibold uppercase tracking-wider text-muted-foreground/80 first:pt-1"
    >
      {label}
    </div>
  )
})

export const SessionHubWorkersColumn = memo(function SessionHubWorkersColumn({
  listRef,
  active,
  selectedIndex,
  inspectedSession,
  inspectedBotSession,
  workers,
  loadingMore,
  onHover,
  onSelect
}: {
  listRef: React.RefObject<HTMLDivElement | null>
  active: boolean
  selectedIndex: number
  inspectedSession: SessionHubExistingSession | null
  inspectedBotSession: Extract<SessionHubExistingSession, { kind: 'bot' }> | null
  workers: readonly SessionHubWorkerItem[]
  loadingMore: boolean
  onHover: (index: number, event: React.MouseEvent) => void
  onSelect: (item: SessionHubWorkerItem) => void
}): React.JSX.Element {
  const t = useTranslate()
  const inspectedBotAccentStyle = inspectedBotSession
    ? botAvatarAccentStyle(inspectedBotSession.bot)
    : undefined
  return (
    <section
      aria-label={t('sessionHub.column.workers', 'Linked Workers')}
      data-session-hub-column="workers"
      className="flex min-h-0 min-w-0 flex-col overflow-hidden bg-muted/10"
    >
      <SessionHubColumnHeader
        title={t('sessionHub.column.workers', 'Linked Workers')}
        subtitle={inspectedBotSession?.ownerName ?? null}
        subtitleStyle={inspectedBotAccentStyle}
        subtitleClassName={
          inspectedBotAccentStyle ? 'bot-avatar-accent-text font-medium' : undefined
        }
        count={workers.length}
        active={active}
      />
      <div
        ref={listRef}
        role="listbox"
        aria-label={t('sessionHub.column.workers', 'Linked Workers')}
        className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-1.5"
      >
        {workers.length > 0 ? (
          <div className="flex flex-col gap-0.5">
            {workers.map((item, index) => (
              <SessionHubWorkerRow
                key={item.id}
                index={index}
                item={item}
                selected={active && selectedIndex === index}
                onHover={onHover}
                onActivate={onSelect}
              />
            ))}
            {loadingMore ? (
              <div className="flex items-center justify-center gap-1.5 py-2 text-2xs text-muted-foreground">
                <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                <span>{t('sessionHub.loadingWorkers', 'Loading more workers…')}</span>
              </div>
            ) : null}
          </div>
        ) : (
          <div
            data-session-hub-workers-empty=""
            className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-muted-foreground"
          >
            <span className="flex size-9 items-center justify-center rounded-full bg-muted/60">
              <BotIcon className="size-4 text-muted-foreground/70" aria-hidden="true" />
            </span>
            <p className="text-xs font-medium text-muted-foreground">
              {inspectedBotSession
                ? t('sessionHub.workersEmptyForBot', 'No linked workers')
                : inspectedSession
                  ? t('sessionHub.workersOnlyBots', 'Only Bot sessions have linked workers')
                  : t('sessionHub.workersIdleTitle', 'Linked Worker sessions')}
            </p>
            <p className="text-2xs text-muted-foreground/80">
              {inspectedBotSession
                ? t(
                    'sessionHub.workersEmptyForBotHint',
                    'This Bot session has not dispatched any workers.'
                  )
                : t(
                    'sessionHub.workersIdleHint',
                    'Hover or focus a Bot session in the middle column to view its workers on the left.'
                  )}
            </p>
          </div>
        )}
      </div>
    </section>
  )
})
