import type { MessageMapTransfer } from './bot-group-message-map'

export type MessageMapScope = 'group' | 'private'

export type MessageMapNavigateAction =
  | { kind: 'worker'; key: string; dispatchId: string }
  | { kind: 'main-chat'; key: string }
  | { kind: 'refresh'; key: string }

export type MessageMapPicture = {
  src: string | null
  fallback: string
  nameColor?: string
  outfit: { src: string; at: readonly [number, number, number, number] } | null
}
export type MessageMapWindowSnapshot = {
  key: string
  scope?: MessageMapScope
  title: string
  transfers: MessageMapTransfer[]
  pictures: Record<string, MessageMapPicture>
  hasEarlier: boolean
  loading: boolean
  error: string | null
}
export type MessageMapMainApi = {
  open: (request: { key: string; title: string }) => Promise<void>
  publish: (snapshot: MessageMapWindowSnapshot) => Promise<void>
  onRequested: (callback: () => void) => () => void
  onEarlier: (callback: (key: string) => void) => () => void
  onNavigate: (callback: (action: MessageMapNavigateAction) => void) => () => void
  onClosed: (callback: (key: string) => void) => () => void
}
export type MessageMapWindowApi = {
  request: () => Promise<void>
  earlier: (key: string) => Promise<void>
  navigate: (action: MessageMapNavigateAction) => Promise<void>
  close: () => Promise<void>
  onSnapshot: (callback: (snapshot: MessageMapWindowSnapshot) => void) => () => void
}
