import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Layers, Search, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { useTranslate } from '@/i18n/use-translate'
import { useShortcutKeyComboDetails } from '@/lib/keyboard/useShortcutLabel'
import type { Bot } from '../../../../shared/bot-types'
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'
import {
  filterSessionHubCreateTargets,
  filterSessionHubExistingSessions,
  type SessionHubColumn,
  type SessionHubCreateTarget,
  type SessionHubExistingSession
} from './session-hub-model'
import { sessionHubBotChatKey } from './use-session-hub-bot-trees'
import { useSessionHubActions } from './use-session-hub-actions'
import { useSessionHubNavigation } from './use-session-hub-navigation'
import { SessionHubCreateRow, SessionHubExistingRow } from './SessionHubRowVisuals'
import {
  SessionHubColumnHeader,
  SessionHubCreateCategoryLabel,
  SessionHubWorkersColumn
} from './SessionHubWorkersColumn'

const ROW_SCROLL_PADDING_PX = 6

/** Instantly clamps the active row into view before paint so rapid keyboard repeat never lags behind smooth-scroll animations. */
function ensureRowVisibleInstant(container: HTMLElement | null, row: HTMLElement | null): void {
  if (!container || !row) {
    return
  }
  const containerRect = container.getBoundingClientRect()
  const rowRect = row.getBoundingClientRect()
  if (rowRect.top < containerRect.top + ROW_SCROLL_PADDING_PX) {
    container.scrollTop -= containerRect.top + ROW_SCROLL_PADDING_PX - rowRect.top
  } else if (rowRect.bottom > containerRect.bottom - ROW_SCROLL_PADDING_PX) {
    container.scrollTop += rowRect.bottom - (containerRect.bottom - ROW_SCROLL_PADDING_PX)
  }
}

export type SessionHubContentProps = {
  createTargets: readonly SessionHubCreateTarget[]
  existingSessions: readonly SessionHubExistingSession[]
  loadingWorkersForKey: string | null
  ensureAllWorkersLoaded: (bot: Bot, chat: BotChatTreeChat) => void
  refreshAgentCatalog: () => Promise<void>
  closeModal: () => void
}

export const SessionHubContent = memo(function SessionHubContent({
  createTargets,
  existingSessions,
  loadingWorkersForKey,
  ensureAllWorkersLoaded,
  refreshAgentCatalog,
  closeModal
}: SessionHubContentProps): React.JSX.Element {
  const t = useTranslate()
  const shortcutCombos = useShortcutKeyComboDetails('sessionHub.toggle')

  const [query, setQuery] = useState('')
  const surfaceRef = useRef<HTMLDivElement | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const createListRef = useRef<HTMLDivElement | null>(null)
  const sessionsListRef = useRef<HTMLDivElement | null>(null)
  const workersListRef = useRef<HTMLDivElement | null>(null)
  const closingForNavigationRef = useRef(false)

  const closeForNavigation = useCallback(() => {
    closingForNavigationRef.current = true
    closeModal()
  }, [closeModal])

  const { busyItemId, handleCreateSession, handleOpenExistingSession, handleOpenWorkerSession } =
    useSessionHubActions({
      closeModal: closeForNavigation,
      refreshAgentCatalog
    })

  const filteredCreateTargets = useMemo(
    () => filterSessionHubCreateTargets(createTargets, query),
    [createTargets, query]
  )
  const filteredExistingSessions = useMemo(
    () => filterSessionHubExistingSessions(existingSessions, query),
    [existingSessions, query]
  )

  const handleInspectBotSession = useCallback(
    (session: Extract<SessionHubExistingSession, { kind: 'bot' }>) => {
      ensureAllWorkersLoaded(session.bot, session.chat)
    },
    [ensureAllWorkersLoaded]
  )

  const handleActivateCreate = useCallback(
    (target: SessionHubCreateTarget) => {
      void handleCreateSession(target)
    },
    [handleCreateSession]
  )

  const handleActivateSession = useCallback(
    (session: SessionHubExistingSession) => {
      void handleOpenExistingSession(session)
    },
    [handleOpenExistingSession]
  )

  const nav = useSessionHubNavigation({
    open: true,
    createTargets: filteredCreateTargets,
    existingSessions: filteredExistingSessions,
    query,
    setQuery,
    searchInputRef,
    onActivateCreate: handleActivateCreate,
    onActivateSession: handleActivateSession,
    onActivateWorker: handleOpenWorkerSession,
    onClose: closeModal,
    onInspectBotSession: handleInspectBotSession
  })

  const { hoverItem } = nav
  const handleHoverCreate = useCallback(
    (index: number, event: React.MouseEvent) => hoverItem('create', index, event),
    [hoverItem]
  )
  const handleHoverSession = useCallback(
    (index: number, event: React.MouseEvent) => hoverItem('sessions', index, event),
    [hoverItem]
  )
  const handleHoverWorker = useCallback(
    (index: number, event: React.MouseEvent) => hoverItem('workers', index, event),
    [hoverItem]
  )

  useLayoutEffect(() => {
    const containerByColumn: Record<SessionHubColumn, HTMLDivElement | null> = {
      create: createListRef.current,
      sessions: sessionsListRef.current,
      workers: workersListRef.current
    }
    const container = containerByColumn[nav.activeColumn]
    const selectedEl = container?.querySelector<HTMLElement>('[data-selected="true"]') ?? null
    ensureRowVisibleInstant(container, selectedEl)
  }, [nav.activeColumn, nav.createIndex, nav.sessionsIndex, nav.workersIndex])

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        closeModal()
      }
    },
    [closeModal]
  )

  const inspectedBotChatKey = nav.inspectedBotSession
    ? sessionHubBotChatKey(nav.inspectedBotSession.bot, nav.inspectedBotSession.chat.chatId)
    : null
  const loadingMoreWorkers =
    inspectedBotChatKey !== null && loadingWorkersForKey === inspectedBotChatKey

  return (
    <Dialog open onOpenChange={handleOpenChange}>
      <DialogContent
        instant
        surface="opaque-panel"
        showCloseButton={false}
        aria-label={t('sessionHub.title', 'Session Hub')}
        data-session-hub-modal=""
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          surfaceRef.current?.focus({ preventScroll: true })
        }}
        onCloseAutoFocus={(event) => {
          if (closingForNavigationRef.current) {
            event.preventDefault()
          }
        }}
        className="w-[1060px] max-w-[94vw] sm:max-w-[94vw] h-[min(640px,82vh)] overflow-hidden"
      >
        <DialogTitle className="sr-only">{t('sessionHub.title', 'Session Hub')}</DialogTitle>
        <DialogDescription className="sr-only">
          {t(
            'sessionHub.description',
            'Create new sessions, switch existing sessions by status, and inspect linked Bot workers.'
          )}
        </DialogDescription>

        <div
          ref={surfaceRef}
          tabIndex={-1}
          data-session-hub-active-column={nav.activeColumn}
          className="flex h-full min-h-0 flex-col outline-none"
          onKeyDown={nav.handleKeyDown}
        >
          <div className="flex h-12 shrink-0 items-center gap-3 border-b border-border px-4">
            <div className="flex shrink-0 items-center gap-2">
              <span className="flex size-6 items-center justify-center rounded-md bg-muted text-foreground">
                <Layers className="size-3.5" aria-hidden="true" />
              </span>
              <span className="text-sm font-semibold text-foreground">
                {t('sessionHub.title', 'Session Hub')}
              </span>
            </div>

            <div className="relative ml-auto flex w-72 max-w-[44vw] items-center">
              <Search
                className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('sessionHub.searchPlaceholder', 'Filter sessions… (press /)')}
                aria-label={t('sessionHub.searchAria', 'Filter sessions')}
                data-session-hub-search=""
                className="h-7 w-full rounded-md border border-border/70 bg-muted/35 pr-7 pl-8 text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:bg-background focus:outline-none"
              />
              {query ? (
                <button
                  type="button"
                  aria-label={t('sessionHub.clearSearch', 'Clear filter')}
                  className="absolute right-1.5 flex size-4 items-center justify-center rounded text-muted-foreground hover:text-foreground"
                  onClick={() => {
                    setQuery('')
                    surfaceRef.current?.focus({ preventScroll: true })
                  }}
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={t('auto.components.ui.dialog.f26c4baeda', 'Close')}
              onClick={closeModal}
            >
              <X className="size-3.5" aria-hidden="true" />
            </Button>
          </div>

          <div className="grid min-h-0 flex-1 grid-cols-[280px_minmax(0,1fr)_248px] divide-x divide-border max-md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)]">
            <SessionHubWorkersColumn
              listRef={workersListRef}
              active={nav.activeColumn === 'workers'}
              selectedIndex={nav.workersIndex}
              inspectedSession={nav.inspectedSession}
              inspectedBotSession={nav.inspectedBotSession}
              workers={nav.linkedWorkers}
              loadingMore={loadingMoreWorkers}
              onHover={handleHoverWorker}
              onSelect={handleOpenWorkerSession}
            />

            <section
              aria-label={t('sessionHub.column.sessions', 'Existing Sessions')}
              data-session-hub-column="sessions"
              className="flex min-h-0 min-w-0 flex-col overflow-hidden"
            >
              <SessionHubColumnHeader
                title={t('sessionHub.column.sessions', 'Existing Sessions')}
                count={filteredExistingSessions.length}
                active={nav.activeColumn === 'sessions'}
              />
              <div
                ref={sessionsListRef}
                role="listbox"
                aria-label={t('sessionHub.column.sessions', 'Existing Sessions')}
                className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-1.5"
              >
                {filteredExistingSessions.length === 0 ? (
                  <div className="flex h-full items-center justify-center px-4 text-center text-xs text-muted-foreground">
                    {query
                      ? t('sessionHub.emptySessionsFiltered', 'No matching sessions')
                      : t('sessionHub.emptySessions', 'No existing sessions yet')}
                  </div>
                ) : (
                  <div className="flex flex-col gap-0.5">
                    {filteredExistingSessions.map((session, index) => (
                      <SessionHubExistingRow
                        key={session.id}
                        index={index}
                        session={session}
                        selected={nav.activeColumn === 'sessions' && nav.sessionsIndex === index}
                        inspected={nav.inspectedSession?.id === session.id}
                        busy={busyItemId === session.id}
                        onHover={handleHoverSession}
                        onActivate={handleActivateSession}
                      />
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section
              aria-label={t('sessionHub.column.create', 'New Session')}
              data-session-hub-column="create"
              className="flex min-h-0 min-w-0 flex-col overflow-hidden"
            >
              <SessionHubColumnHeader
                title={t('sessionHub.column.create', 'New Session')}
                count={filteredCreateTargets.length}
                active={nav.activeColumn === 'create'}
              />
              <div
                ref={createListRef}
                role="listbox"
                aria-label={t('sessionHub.column.create', 'New Session')}
                className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-1.5"
              >
                {filteredCreateTargets.length === 0 ? (
                  <div className="flex h-full items-center justify-center px-4 text-center text-xs text-muted-foreground">
                    {t('sessionHub.emptyCreate', 'No matching targets')}
                  </div>
                ) : (
                  filteredCreateTargets.map((target, index) => {
                    const prevKind = index > 0 ? filteredCreateTargets[index - 1]?.kind : null
                    return (
                      <div key={target.id}>
                        {prevKind !== target.kind ? (
                          <SessionHubCreateCategoryLabel kind={target.kind} />
                        ) : null}
                        <SessionHubCreateRow
                          index={index}
                          target={target}
                          selected={nav.activeColumn === 'create' && nav.createIndex === index}
                          busy={busyItemId === target.id}
                          onHover={handleHoverCreate}
                          onActivate={handleActivateCreate}
                        />
                      </div>
                    )
                  })
                )}
              </div>
            </section>
          </div>

          <div className="flex h-9 shrink-0 items-center justify-between gap-4 border-t border-border/70 bg-muted/20 px-4 text-2xs text-muted-foreground">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <ShortcutKeyCombo keys={['↑', '↓']} size="compact" doubleTap />
                <span>{t('sessionHub.footer.move', 'Navigate')}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <ShortcutKeyCombo keys={['←', '→']} size="compact" doubleTap />
                <span>/</span>
                <ShortcutKeyCombo keys={['Tab']} size="compact" />
                <span>{t('sessionHub.footer.switchColumn', 'Switch column')}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <ShortcutKeyCombo keys={['↵']} size="compact" />
                <span>{t('sessionHub.footer.confirm', 'Create / Open')}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <ShortcutKeyCombo keys={['Esc']} size="compact" />
                <span>{t('sessionHub.footer.close', 'Close')}</span>
              </span>
            </div>
            {shortcutCombos[0] ? (
              <span className="hidden shrink-0 items-center gap-1.5 sm:inline-flex">
                <span>{t('sessionHub.title', 'Session Hub')}</span>
                <ShortcutKeyCombo
                  keys={shortcutCombos[0].keys}
                  doubleTap={shortcutCombos[0].doubleTap}
                  size="compact"
                />
              </span>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
})
