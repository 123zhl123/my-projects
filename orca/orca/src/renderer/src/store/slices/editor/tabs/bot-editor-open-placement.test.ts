import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readBots } from '@/lib/bot-catalog-snapshot'
import { makeTestBot } from '../../../../../../main/bots/bot.test-fixture'
import { createEditorTabsStore } from '../editor-slice-test-harness'
import { makeStructuredChatTab } from '../../tabs/tab-group.test-fixture'

vi.mock('@/lib/bot-catalog-snapshot', () => ({ readBots: vi.fn(() => []) }))

const WORKSPACE = 'folder:w1'

function botStore() {
  const store = createEditorTabsStore()
  store.setState({ activeWorktreeId: WORKSPACE })
  const chat = store.getState().createUnifiedTab(WORKSPACE, 'agent-session', {
    entityId: 'chat-1',
    executionHostId: 'local'
  })
  return { store, chat }
}

function file(worktreeId: string, name: string) {
  return {
    filePath: `/bot/${name}`,
    relativePath: name,
    worktreeId,
    mode: 'edit' as const,
    language: 'markdown',
    readOnly: true
  }
}

describe('Bot editor placement state', () => {
  beforeEach(() => {
    vi.mocked(readBots).mockReturnValue([makeTestBot({ chatSessionId: 'chat-1' })])
  })

  it('keeps chat selected, reuses one file group across focus changes and collapses it on last close', () => {
    const { store, chat } = botStore()
    const first = store.getState().openFile(file(WORKSPACE, 'SOUL.md'))
    expect(store.getState().layoutByWorktree[WORKSPACE]).toMatchObject({
      type: 'split',
      direction: 'horizontal',
      first: { groupId: chat.groupId }
    })
    const editorGroup = store
      .getState()
      .groupsByWorktree[WORKSPACE].find((g) => g.id !== chat.groupId)!
    store.getState().focusGroup(WORKSPACE, chat.groupId)
    const second = store.getState().openFile(file(WORKSPACE, 'MEMORY.md'))
    const state = store.getState()
    expect(state.groupsByWorktree[WORKSPACE]).toHaveLength(2)
    expect(state.groupsByWorktree[WORKSPACE].find((g) => g.id === chat.groupId)?.activeTabId).toBe(
      chat.id
    )
    expect(
      state.unifiedTabsByWorktree[WORKSPACE]
        .filter((t) => t.groupId === editorGroup.id)
        .map((t) => t.entityId)
    ).toEqual([first, second])
    state.closeFile(first)
    expect(store.getState().groupsByWorktree[WORKSPACE]).toHaveLength(2)
    store.getState().closeFile(second)
    expect(store.getState().layoutByWorktree[WORKSPACE]).toEqual({
      type: 'leaf',
      groupId: chat.groupId
    })
    expect(store.getState().groupsByWorktree[WORKSPACE][0].activeTabId).toBe(chat.id)
  })

  it('preserves view ids and unsaved drafts when moving previously opened files off chat', () => {
    vi.mocked(readBots).mockReturnValue([])
    const { store, chat } = botStore()
    const id = store.getState().openFile(file(WORKSPACE, 'SOUL.md'), { preview: true })
    const oldTab = store.getState().unifiedTabsByWorktree[WORKSPACE].find((t) => t.entityId === id)!
    store.setState({ editorDrafts: { [id]: 'unsaved soul' } })
    vi.mocked(readBots).mockReturnValue([makeTestBot()])
    store.getState().openFile(file(WORKSPACE, 'MEMORY.md'))
    const state = store.getState()
    expect(state.editorDrafts[id]).toBe('unsaved soul')
    expect(state.unifiedTabsByWorktree[WORKSPACE].find((t) => t.id === oldTab.id)?.isPreview).toBe(
      false
    )
    expect(
      state.unifiedTabsByWorktree[WORKSPACE].find((t) => t.id === oldTab.id)?.groupId
    ).not.toBe(chat.groupId)
    expect(state.groupsByWorktree[WORKSPACE].find((g) => g.id === chat.groupId)?.activeTabId).toBe(
      chat.id
    )
  })

  it('keeps Bot, other Bot and ordinary project layouts independent', () => {
    vi.mocked(readBots).mockReturnValue([
      makeTestBot(),
      makeTestBot({ id: 'bot-2', folderWorkspaceId: 'other-bot' })
    ])
    const { store, chat } = botStore()
    store.getState().openFile(file(WORKSPACE, 'SOUL.md'))
    const layout = store.getState().layoutByWorktree[WORKSPACE]
    for (const workspaceId of ['folder:other-bot', 'wt-1']) {
      const other = makeStructuredChatTab({
        id: workspaceId,
        worktreeId: workspaceId,
        entityId: workspaceId
      })
      store
        .getState()
        .createUnifiedTab(workspaceId, other.contentType, { entityId: other.entityId })
      store.setState({ activeWorktreeId: workspaceId })
      store.getState().openFile(file(workspaceId, 'report.md'))
      expect(store.getState().groupsByWorktree[workspaceId]).toHaveLength(
        workspaceId === 'wt-1' ? 1 : 2
      )
    }
    expect(store.getState().layoutByWorktree[WORKSPACE]).toBe(layout)
    expect(
      store.getState().groupsByWorktree[WORKSPACE].find((g) => g.id === chat.groupId)?.activeTabId
    ).toBe(chat.id)
  })

  it('routes message links to the same file pane and refuses a stale captured target', () => {
    const { store, chat } = botStore()
    store.getState().openFile(file(WORKSPACE, 'SOUL.md'))
    const result = store.getState().openFileForLink(file(WORKSPACE, 'report.md'), undefined, {
      workspaceId: WORKSPACE,
      sourceTabId: chat.id,
      hostId: 'local'
    })
    expect(result?.groupId).not.toBe(chat.groupId)
    expect(store.getState().groupsByWorktree[WORKSPACE]).toHaveLength(2)
    const before = store.getState()
    const refused = store.getState().openFileForLink(file(WORKSPACE, 'missing.md'), undefined, {
      workspaceId: WORKSPACE,
      sourceTabId: chat.id,
      hostId: 'local',
      targetGroupId: 'closed'
    })
    expect(refused).toBeNull()
    expect(store.getState().openFiles).toBe(before.openFiles)
  })

  it('splits the Bot placement workspace while retaining the file content owner', () => {
    const { store, chat } = botStore()
    const id = store.getState().openFile(file('wt-1', 'report.md'), {
      placementWorkspaceId: WORKSPACE
    })
    const state = store.getState()
    expect(state.openFiles.find((entry) => entry.id === id)?.worktreeId).toBe('wt-1')
    expect(state.groupsByWorktree[WORKSPACE]).toHaveLength(2)
    expect(state.layoutByWorktree[WORKSPACE]).toMatchObject({
      type: 'split',
      first: { groupId: chat.groupId }
    })
    expect(state.groupsByWorktree['wt-1']).toBeUndefined()
  })
})
