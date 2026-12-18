import { describe, expect, it } from 'vitest'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { resolveBotPrivateChatTab } from './bot-private-chat-tab'

function tab(id: string, overrides: Partial<Tab> = {}): Tab {
  return {
    id,
    entityId: id,
    worktreeId: 'folder:bot',
    groupId: 'chat-pane',
    executionHostId: 'local',
    contentType: 'agent-session',
    label: id,
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt: 1,
    ...overrides
  }
}

describe('Bot chat context while viewing a file', () => {
  it('returns to the last viewed conversation in this pane, even when another split was used more recently', () => {
    const home = tab('home', { lastFocusedAt: 10 })
    const conversation = tab('side-chat', { lastFocusedAt: 30 })
    const file = tab('memory', { contentType: 'editor', lastFocusedAt: 40 })
    const otherSplit = tab('other-chat', { groupId: 'other-pane', lastFocusedAt: 100 })
    const tabs = [home, conversation, file, otherSplit]

    expect(resolveBotPrivateChatTab(tabs, 'chat-pane', file.id)).toBe(conversation)
    expect(resolveBotPrivateChatTab(tabs, 'chat-pane', home.id)).toBe(home)
    expect(resolveBotPrivateChatTab(tabs, 'chat-pane', otherSplit.id)).toBe(conversation)
  })

  it('leaves an editor-only split without a borrowed chat context', () => {
    const tabs = [tab('home'), tab('memory', { groupId: 'editor-pane', contentType: 'editor' })]
    expect(resolveBotPrivateChatTab(tabs, 'editor-pane', 'memory')).toBeUndefined()
  })
})
