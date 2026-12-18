import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bot } from '../../../../shared/bot-types'
import { structuredAgentSessionStatusPaneKey } from '../../../../shared/agent-session/view/structured-agent-session-tab'
import { botChatViewKey, getBotChatViewMode, setBotChatViewMode } from './bot-chat-view-mode'

type MockOpenBotSessionOptions = {
  preserveViewMode?: boolean
  onOpened?: (openedSessionId: string) => void
}

const openBotSessionSpy = vi.fn()
let nextOpenedSessionId: string | null = null
let deferOnOpened = false
let pendingOnOpened: (() => void) | null = null

const storeState = {
  activeView: 'terminal',
  activeWorkspaceKey: 'other-workspace',
  activeWorktreeId: 'other-workspace',
  unifiedTabsByWorktree: {} as Record<
    string,
    { id: string; contentType: string; entityId: string }[]
  >,
  groupsByWorktree: {} as Record<string, { id: string; activeTabId?: string | null }[]>,
  activeGroupIdByWorktree: {} as Record<string, string | undefined>
}

let cachedTree: {
  chats: {
    chatId: string
    liveSessionId?: string
    title: string
    origin: 'home' | 'side'
    live: 'idle'
    lastActiveAt: number
    unread: boolean
    closed: boolean
    running: {
      key: string
      dispatchId: string
      title: string
      state: 'running'
      startedAt: number
    }[]
    runningTotal: number
    finished: {
      key: string
      dispatchId: string
      title: string
      state: 'done'
      startedAt: number
      settledAt: number
    }[]
    finishedTotal: number
    failedTotal: number
  }[]
  workspaceChats: Record<string, string>
}

vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => storeState
  }
}))

vi.mock('./bot-session-open', () => ({
  openBotSession: (bot: Bot, sessionId: string, options?: MockOpenBotSessionOptions) => {
    openBotSessionSpy(bot, sessionId, options)
    // Mirror real openBotSession behavior: without preserveViewMode, it resets viewMode to chat.
    if (!options?.preserveViewMode && sessionId) {
      setBotChatViewMode(botChatViewKey(bot.hostId, bot.id, sessionId), { kind: 'chat' })
    }
    const resolvedOpenedId = nextOpenedSessionId ?? sessionId
    const fire = (): void => {
      options?.onOpened?.(resolvedOpenedId)
    }
    if (deferOnOpened) {
      pendingOnOpened = fire
    } else {
      fire()
    }
  }
}))

vi.mock('./use-bot-chat-tree', () => ({
  readCachedBotChatTree: () => cachedTree
}))

import { botChatTreeWorkerSeed } from './BotChatTreeWorkerRow'
import { openBotWorkerInBotView } from './bot-worker-navigation'

const TEST_BOT = {
  id: 'bot-orca',
  hostId: 'local',
  name: 'orca研发 Bot',
  folder: 'orca-bot',
  folderWorkspaceId: 'folder-orca-bot',
  chatSessionId: 'home-live',
  agent: 'codex',
  avatar: null,
  createdAt: 1,
  updatedAt: 1
} as Bot

describe('openBotWorkerInBotView & botChatTreeWorkerSeed', () => {
  beforeEach(() => {
    openBotSessionSpy.mockClear()
    nextOpenedSessionId = null
    deferOnOpened = false
    pendingOnOpened = null
    storeState.activeView = 'terminal'
    storeState.activeWorkspaceKey = 'other-workspace'
    storeState.activeWorktreeId = 'other-workspace'
    storeState.unifiedTabsByWorktree = {}
    cachedTree = {
      chats: [
        {
          chatId: 'home-root',
          liveSessionId: 'home-live',
          title: 'Home Chat',
          origin: 'home',
          live: 'idle',
          lastActiveAt: 100,
          unread: false,
          closed: false,
          running: [],
          runningTotal: 0,
          finished: [
            {
              key: 'dispatch:ctx-worker-1',
              dispatchId: 'ctx-worker-1',
              title: '继续优化 bot 右侧信息',
              state: 'done',
              startedAt: 50,
              settledAt: 100
            }
          ],
          finishedTotal: 1,
          failedTotal: 0
        }
      ],
      workspaceChats: {}
    }
    for (const id of ['home-root', 'home-live', 'home-cleared-successor']) {
      setBotChatViewMode(botChatViewKey(TEST_BOT.hostId, TEST_BOT.id, id), { kind: 'chat' })
    }
  })

  it('preserves worker viewMode and passes seed when jumping to a worker from another workspace', () => {
    const workerSessionId = '11111111-1111-4111-8111-111111111111'
    const seed = botChatTreeWorkerSeed({
      key: 'dispatch:ctx-worker-1',
      dispatchId: 'ctx-worker-1',
      title: '继续优化 bot 右侧信息',
      state: 'done',
      agent: 'codex',
      worktreeId: 'wt-right-panel',
      paneKey: structuredAgentSessionStatusPaneKey(workerSessionId),
      startedAt: 50,
      settledAt: 100
    })

    expect(seed).toBeDefined()
    expect(seed?.chatSessionId).toBe(workerSessionId)
    expect(seed?.state).toBe('completed')

    const opened = openBotWorkerInBotView(TEST_BOT, 'ctx-worker-1', 'home-root', seed)
    expect(opened).toBe(true)
    expect(openBotSessionSpy).toHaveBeenCalledWith(
      TEST_BOT,
      'home-live',
      expect.objectContaining({ preserveViewMode: true, onOpened: expect.any(Function) })
    )

    const viewKey = botChatViewKey(TEST_BOT.hostId, TEST_BOT.id, 'home-live')
    expect(getBotChatViewMode(viewKey)).toEqual({
      kind: 'worker',
      dispatchId: 'ctx-worker-1',
      seed
    })
  })

  it('aligns viewKey to an open Bot chat tab even when the cached chat tree uses a root session id', () => {
    storeState.unifiedTabsByWorktree = {
      'folder:folder-orca-bot': [
        { id: 'tab-home', contentType: 'agent-session', entityId: 'home-root' }
      ]
    }
    const opened = openBotWorkerInBotView(TEST_BOT, 'ctx-worker-1', 'home-live')
    expect(opened).toBe(true)
    expect(openBotSessionSpy).toHaveBeenCalledWith(
      TEST_BOT,
      'home-root',
      expect.objectContaining({ preserveViewMode: true })
    )
    expect(getBotChatViewMode(botChatViewKey(TEST_BOT.hostId, TEST_BOT.id, 'home-root'))).toEqual({
      kind: 'worker',
      dispatchId: 'ctx-worker-1'
    })
  })

  it('applies worker viewMode to the canonical session id opened after /clear lineage resolution', () => {
    cachedTree.chats[0]!.liveSessionId = undefined
    nextOpenedSessionId = 'home-cleared-successor'
    const opened = openBotWorkerInBotView(TEST_BOT, 'ctx-worker-1', 'home-root')
    expect(opened).toBe(true)
    expect(
      getBotChatViewMode(botChatViewKey(TEST_BOT.hostId, TEST_BOT.id, 'home-cleared-successor'))
    ).toEqual({
      kind: 'worker',
      dispatchId: 'ctx-worker-1'
    })
  })

  it('does not let a stale async onOpened callback clobber a newer explicit return to main chat', () => {
    deferOnOpened = true
    nextOpenedSessionId = 'home-cleared-successor'

    const opened = openBotWorkerInBotView(TEST_BOT, 'ctx-worker-1', 'home-root')
    expect(opened).toBe(true)
    expect(pendingOnOpened).not.toBeNull()

    // User explicitly switches back to main chat before the async reveal completes.
    setBotChatViewMode(botChatViewKey(TEST_BOT.hostId, TEST_BOT.id, 'home-live'), { kind: 'chat' })
    pendingOnOpened?.()

    expect(
      getBotChatViewMode(botChatViewKey(TEST_BOT.hostId, TEST_BOT.id, 'home-cleared-successor'))
    ).toEqual({ kind: 'chat' })
  })

  it('matches an open Home tab via bot.chatSessionId even when cached tree lacks liveSessionId', () => {
    cachedTree.chats[0]!.liveSessionId = undefined
    storeState.unifiedTabsByWorktree = {
      'folder:folder-orca-bot': [
        { id: 'tab-home-live', contentType: 'agent-session', entityId: 'home-live' }
      ]
    }
    const opened = openBotWorkerInBotView(TEST_BOT, 'ctx-worker-1', 'home-root')
    expect(opened).toBe(true)
    expect(openBotSessionSpy).toHaveBeenCalledWith(
      TEST_BOT,
      'home-live',
      expect.objectContaining({ preserveViewMode: true })
    )
    expect(getBotChatViewMode(botChatViewKey(TEST_BOT.hostId, TEST_BOT.id, 'home-live'))).toEqual({
      kind: 'worker',
      dispatchId: 'ctx-worker-1'
    })
    expect(getBotChatViewMode(botChatViewKey(TEST_BOT.hostId, TEST_BOT.id, 'home-root'))).toEqual({
      kind: 'worker',
      dispatchId: 'ctx-worker-1'
    })
  })
})
