import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'

/** Files share the pane with chats; returning must keep the pane's most recently viewed conversation. */
export function resolveBotPrivateChatTab(
  tabs: readonly Tab[],
  groupId: string,
  activeTabId: string | null | undefined
): Tab | undefined {
  const chats = tabs.filter((tab) => tab.groupId === groupId && tab.contentType === 'agent-session')
  return (
    chats.find((tab) => tab.id === activeTabId) ??
    chats.toSorted((a, b) => (b.lastFocusedAt ?? b.createdAt) - (a.lastFocusedAt ?? a.createdAt))[0]
  )
}
