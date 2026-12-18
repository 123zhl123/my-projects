import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  SessionHubColumn,
  SessionHubCreateTarget,
  SessionHubExistingSession,
  SessionHubWorkerItem
} from './session-hub-model'
import {
  INITIAL_SESSION_HUB_NAV_STATE,
  clampSessionHubIndex,
  hoverSessionHubItem,
  moveSessionHubHorizontal,
  resolveSessionHubNavState,
  stepSessionHubVertical,
  type SessionHubNavState
} from './session-hub-navigation-math'

const NO_WORKERS: readonly SessionHubWorkerItem[] = []
/** Delay extra paginated worker-history RPCs while rapidly arrowing through Bot rows. */
const WORKER_HISTORY_LOAD_DEBOUNCE_MS = 120

type UseSessionHubNavigationInput = {
  open: boolean
  createTargets: readonly SessionHubCreateTarget[]
  existingSessions: readonly SessionHubExistingSession[]
  query: string
  setQuery: (next: string) => void
  searchInputRef: React.RefObject<HTMLInputElement | null>
  onActivateCreate: (target: SessionHubCreateTarget) => void
  onActivateSession: (session: SessionHubExistingSession) => void
  onActivateWorker: (worker: SessionHubWorkerItem) => void
  onClose: () => void
  onInspectBotSession: (session: Extract<SessionHubExistingSession, { kind: 'bot' }>) => void
}

export function useSessionHubNavigation({
  open,
  createTargets,
  existingSessions,
  query,
  setQuery,
  searchInputRef,
  onActivateCreate,
  onActivateSession,
  onActivateWorker,
  onClose,
  onInspectBotSession
}: UseSessionHubNavigationInput) {
  const [navState, setNavState] = useState<SessionHubNavState>(INITIAL_SESSION_HUB_NAV_STATE)
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null)
  const wasOpenRef = useRef(false)

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setNavState(INITIAL_SESSION_HUB_NAV_STATE)
      lastPointerRef.current = null
    }
    wasOpenRef.current = open
  }, [open])

  const resolvedNavState = resolveSessionHubNavState(navState, existingSessions)
  const createIndex = clampSessionHubIndex(resolvedNavState.createIndex, createTargets.length)
  const sessionsIndex = resolvedNavState.sessionsIndex
  const resolvedInspectedSessionId = resolvedNavState.inspectedSessionId

  const inspectedSession = useMemo(() => {
    if (!resolvedInspectedSessionId) {
      return null
    }
    return existingSessions.find((session) => session.id === resolvedInspectedSessionId) ?? null
  }, [existingSessions, resolvedInspectedSessionId])

  const inspectedBotSession = inspectedSession?.kind === 'bot' ? inspectedSession : null
  const linkedWorkers = inspectedBotSession ? inspectedBotSession.workers : NO_WORKERS
  const activeColumn = resolvedNavState.activeColumn
  const workersIndex = clampSessionHubIndex(navState.workersIndex, linkedWorkers.length)

  useEffect(() => {
    if (!open || !inspectedBotSession) {
      return
    }
    if (inspectedBotSession.chat.finishedTotal <= inspectedBotSession.chat.finished.length) {
      return
    }
    const timer = window.setTimeout(() => {
      onInspectBotSession(inspectedBotSession)
    }, WORKER_HISTORY_LOAD_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [open, inspectedBotSession, onInspectBotSession])

  const hoverItem = useCallback(
    (column: SessionHubColumn, index: number, event: React.MouseEvent) => {
      const prevPointer = lastPointerRef.current
      if (prevPointer && prevPointer.x === event.clientX && prevPointer.y === event.clientY) {
        return
      }
      lastPointerRef.current = { x: event.clientX, y: event.clientY }
      setNavState((prev) => hoverSessionHubItem(prev, column, index, existingSessions))
    },
    [existingSessions]
  )

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (event.nativeEvent.isComposing || event.key === 'Process') {
        return
      }
      const inSearchInput =
        searchInputRef.current !== null && document.activeElement === searchInputRef.current

      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
        return
      }

      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const delta: -1 | 1 = event.key === 'ArrowDown' ? 1 : -1
        setNavState((prev) =>
          stepSessionHubVertical(prev, delta, createTargets.length, existingSessions)
        )
        return
      }

      if (event.key === 'Tab') {
        event.preventDefault()
        const direction = event.shiftKey ? 'left' : 'right'
        setNavState((prev) =>
          moveSessionHubHorizontal(prev, direction, true, createTargets.length, existingSessions)
        )
        return
      }

      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        const input = searchInputRef.current
        if (inSearchInput && input && query.length > 0) {
          const selectionCollapsed = input.selectionStart === input.selectionEnd
          const atEdge =
            event.key === 'ArrowLeft'
              ? selectionCollapsed && input.selectionStart === 0
              : selectionCollapsed && input.selectionEnd === query.length
          if (!atEdge) {
            return
          }
        }
        event.preventDefault()
        const direction = event.key === 'ArrowLeft' ? 'left' : 'right'
        setNavState((prev) =>
          moveSessionHubHorizontal(prev, direction, false, createTargets.length, existingSessions)
        )
        return
      }

      if (event.key === 'Enter') {
        event.preventDefault()
        if (activeColumn === 'create') {
          const target = createTargets[createIndex]
          if (target) {
            onActivateCreate(target)
          }
          return
        }
        if (activeColumn === 'sessions') {
          const session = existingSessions[sessionsIndex]
          if (session) {
            onActivateSession(session)
          }
          return
        }
        const worker = linkedWorkers[workersIndex]
        if (worker) {
          onActivateWorker(worker)
        }
        return
      }

      if (
        !inSearchInput &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        event.key.length === 1
      ) {
        const input = searchInputRef.current
        if (!input) {
          return
        }
        event.preventDefault()
        input.focus()
        if (event.key !== '/') {
          setQuery(`${query}${event.key}`)
        }
      }
    },
    [
      activeColumn,
      createIndex,
      createTargets,
      existingSessions,
      linkedWorkers,
      onActivateCreate,
      onActivateSession,
      onActivateWorker,
      onClose,
      query,
      searchInputRef,
      sessionsIndex,
      setQuery,
      workersIndex
    ]
  )

  return {
    activeColumn,
    createIndex,
    sessionsIndex,
    workersIndex,
    inspectedSession,
    inspectedBotSession,
    linkedWorkers,
    hoverItem,
    handleKeyDown
  }
}
