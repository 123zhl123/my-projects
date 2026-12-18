import type {
  SessionHubColumn,
  SessionHubExistingSession,
  SessionHubWorkerItem
} from './session-hub-model'

const NO_WORKERS: readonly SessionHubWorkerItem[] = []

export type SessionHubColumnCounts = {
  create: number
  sessions: number
  workers: number
}

export type SessionHubNavState = {
  activeColumn: SessionHubColumn
  createIndex: number
  sessionsIndex: number
  workersIndex: number
  inspectedSessionId: string | null
}

export const INITIAL_SESSION_HUB_NAV_STATE: SessionHubNavState = {
  activeColumn: 'sessions',
  createIndex: 0,
  sessionsIndex: 0,
  workersIndex: 0,
  inspectedSessionId: null
}

export function clampSessionHubIndex(index: number, length: number): number {
  if (length <= 0) {
    return 0
  }
  return Math.max(0, Math.min(index, length - 1))
}

export function stepSessionHubIndex(index: number, delta: -1 | 1, length: number): number {
  if (length <= 0) {
    return 0
  }
  return (index + delta + length) % length
}

export function resolveHorizontalColumnMove(
  current: SessionHubColumn,
  direction: 'left' | 'right',
  counts: SessionHubColumnCounts,
  wrap = false
): SessionHubColumn {
  const available: SessionHubColumn[] = []
  if (counts.workers > 0) {
    available.push('workers')
  }
  if (counts.sessions > 0) {
    available.push('sessions')
  }
  if (counts.create > 0) {
    available.push('create')
  }
  if (available.length === 0) {
    return current
  }
  const currentPos = available.indexOf(current)
  if (currentPos === -1) {
    return available[0]!
  }
  const delta = direction === 'right' ? 1 : -1
  if (wrap) {
    return available[(currentPos + delta + available.length) % available.length]!
  }
  const nextPos = currentPos + delta
  if (nextPos < 0 || nextPos >= available.length) {
    return current
  }
  return available[nextPos]!
}

export function workersForInspectedSession(
  existingSessions: readonly SessionHubExistingSession[],
  sessionId: string | null
): readonly SessionHubWorkerItem[] {
  if (!sessionId) {
    return NO_WORKERS
  }
  const matched = existingSessions.find((session) => session.id === sessionId)
  return matched?.kind === 'bot' ? matched.workers : NO_WORKERS
}

export function resolveSessionHubNavState(
  state: SessionHubNavState,
  existingSessions: readonly SessionHubExistingSession[]
): SessionHubNavState {
  const sessionsIndex = clampSessionHubIndex(state.sessionsIndex, existingSessions.length)
  let activeColumn = state.activeColumn
  if (
    activeColumn === 'workers' &&
    workersForInspectedSession(existingSessions, state.inspectedSessionId).length === 0
  ) {
    activeColumn = 'sessions'
  }
  if (activeColumn === 'sessions' && existingSessions.length === 0) {
    activeColumn = 'create'
  }
  const inspectedSessionId =
    activeColumn === 'sessions'
      ? (existingSessions[sessionsIndex]?.id ?? null)
      : state.inspectedSessionId
  return activeColumn === state.activeColumn &&
    sessionsIndex === state.sessionsIndex &&
    inspectedSessionId === state.inspectedSessionId
    ? state
    : { ...state, activeColumn, sessionsIndex, inspectedSessionId }
}

export function stepSessionHubVertical(
  prev: SessionHubNavState,
  delta: -1 | 1,
  createTargetsLength: number,
  existingSessions: readonly SessionHubExistingSession[]
): SessionHubNavState {
  const current = resolveSessionHubNavState(prev, existingSessions)
  const prevWorkers = workersForInspectedSession(existingSessions, current.inspectedSessionId)
  const effectiveColumn = current.activeColumn

  if (effectiveColumn === 'create') {
    const nextCreate = stepSessionHubIndex(
      clampSessionHubIndex(current.createIndex, createTargetsLength),
      delta,
      createTargetsLength
    )
    if (nextCreate === current.createIndex && current.activeColumn === 'create') {
      return current
    }
    return { ...current, activeColumn: 'create', createIndex: nextCreate }
  }

  if (effectiveColumn === 'sessions') {
    const nextSessions = stepSessionHubIndex(
      clampSessionHubIndex(current.sessionsIndex, existingSessions.length),
      delta,
      existingSessions.length
    )
    const nextInspectedId = existingSessions[nextSessions]?.id ?? null
    if (
      nextSessions === current.sessionsIndex &&
      current.activeColumn === 'sessions' &&
      current.inspectedSessionId === nextInspectedId
    ) {
      return current
    }
    return {
      ...current,
      activeColumn: 'sessions',
      sessionsIndex: nextSessions,
      workersIndex: 0,
      inspectedSessionId: nextInspectedId
    }
  }

  const nextWorkers = stepSessionHubIndex(
    clampSessionHubIndex(current.workersIndex, prevWorkers.length),
    delta,
    prevWorkers.length
  )
  if (nextWorkers === current.workersIndex && current.activeColumn === 'workers') {
    return current
  }
  return { ...current, activeColumn: 'workers', workersIndex: nextWorkers }
}

export function moveSessionHubHorizontal(
  prev: SessionHubNavState,
  direction: 'left' | 'right',
  wrap: boolean,
  createTargetsLength: number,
  existingSessions: readonly SessionHubExistingSession[]
): SessionHubNavState {
  const current = resolveSessionHubNavState(prev, existingSessions)
  const prevWorkers = workersForInspectedSession(existingSessions, current.inspectedSessionId)
  const counts: SessionHubColumnCounts = {
    create: createTargetsLength,
    sessions: existingSessions.length,
    workers: prevWorkers.length
  }
  const nextColumn = resolveHorizontalColumnMove(current.activeColumn, direction, counts, wrap)
  if (nextColumn === current.activeColumn) {
    return current
  }
  if (nextColumn === 'create') {
    return { ...current, activeColumn: 'create' }
  }
  if (nextColumn === 'sessions') {
    const clampedSessions = clampSessionHubIndex(current.sessionsIndex, existingSessions.length)
    return {
      ...current,
      activeColumn: 'sessions',
      sessionsIndex: clampedSessions,
      inspectedSessionId: existingSessions[clampedSessions]?.id ?? null
    }
  }
  return { ...current, activeColumn: 'workers' }
}

export function hoverSessionHubItem(
  prev: SessionHubNavState,
  column: SessionHubColumn,
  index: number,
  existingSessions: readonly SessionHubExistingSession[]
): SessionHubNavState {
  if (column === 'create') {
    if (prev.activeColumn === 'create' && prev.createIndex === index) {
      return prev
    }
    return { ...prev, activeColumn: 'create', createIndex: index }
  }
  if (column === 'sessions') {
    const nextSessionId = existingSessions[index]?.id ?? null
    if (
      prev.activeColumn === 'sessions' &&
      prev.sessionsIndex === index &&
      prev.inspectedSessionId === nextSessionId
    ) {
      return prev
    }
    return {
      ...prev,
      activeColumn: 'sessions',
      sessionsIndex: index,
      workersIndex: nextSessionId !== prev.inspectedSessionId ? 0 : prev.workersIndex,
      inspectedSessionId: nextSessionId
    }
  }
  if (prev.activeColumn === 'workers' && prev.workersIndex === index) {
    return prev
  }
  return { ...prev, activeColumn: 'workers', workersIndex: index }
}
