import { useCallback, useEffect, useSyncExternalStore } from 'react'
import type { BotGroup } from '../../../../shared/bots/bot-group'

const slots = new Map<string, HTMLSpanElement>()
const owners = new Set<string>()
const requests = new Set<string>()
const listeners = new Set<() => void>()
const notify = (): void => listeners.forEach((listener) => listener())
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function botGroupCreateMenuKey(
  group: Pick<BotGroup, 'hostId' | 'folderWorkspaceId'>
): string {
  return `${group.hostId}/${group.folderWorkspaceId}`
}

export function requestBotGroupCreateMenu(key: string): void {
  requests.add(key)
  notify()
}

export function useBotGroupCreateMenuSlot(key: string): {
  ref: (node: HTMLSpanElement | null) => void
  owned: boolean
} {
  const owned = useSyncExternalStore(
    subscribe,
    () => owners.has(key),
    () => false
  )
  const ref = useCallback(
    (node: HTMLSpanElement | null) => {
      if (node) {
        slots.set(key, node)
      } else {
        slots.delete(key)
        requests.delete(key)
      }
      notify()
    },
    [key]
  )
  return { ref, owned }
}

/** The active pane keeps its original menu controller; only its trigger moves to the sidebar. */
export function useBotGroupCreateMenuHost(
  key: string | null,
  setOpen: (open: boolean) => void
): HTMLSpanElement | null {
  const host = useSyncExternalStore(
    subscribe,
    () => (key ? (slots.get(key) ?? null) : null),
    () => null
  )
  const requested = useSyncExternalStore(
    subscribe,
    () => key !== null && requests.has(key),
    () => false
  )
  useEffect(() => {
    if (!key) {
      return
    }
    owners.add(key)
    notify()
    return () => {
      owners.delete(key)
      setOpen(false)
      notify()
    }
  }, [key, setOpen])
  useEffect(() => {
    if (key && host && requested) {
      requests.delete(key)
      setOpen(true)
      notify()
    } else if (!host) {
      setOpen(false)
    }
  }, [key, host, requested, setOpen])
  return host
}
