import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bot } from '../../../../shared/bot-types'
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'
import type * as BotCatalog from '@/lib/bot-catalog'

const { openHome, openSession, openHistory, showError } = vi.hoisted(() => ({
  openHome: vi.fn(),
  openSession: vi.fn(),
  openHistory: vi.fn(),
  showError: vi.fn()
}))

vi.mock('sonner', () => ({ toast: { error: showError } }))
vi.mock('@/lib/bot-catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof BotCatalog>()),
  openBotHomeTab: openHome
}))
vi.mock('./bot-session-open', () => ({ openBotSession: openSession }))
vi.mock('../right-sidebar/ai-vault/panel/agent-session-history-modal', () => ({
  openAgentSessionHistoryModal: openHistory
}))

import { openBotChat } from './BotChatTreeGroup'
import {
  openDesktopStructuredSession,
  structuredSessionOpenFeedback
} from '@/lib/agent-session/open/activate-ai-vault-structured-session'

const bot: Bot = {
  id: 'bot',
  name: 'Bot',
  hostId: 'local',
  folder: 'bot',
  folderWorkspaceId: 'bot-home',
  chatSessionId: 'new-home',
  agent: 'codex',
  avatar: null,
  paused: false,
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  github: null,
  linear: null,
  createdAt: 1,
  updatedAt: 1
}

function chat(origin: 'home' | 'side', closed: boolean): BotChatTreeChat {
  return {
    chatId: 'selected-history',
    title: 'Previous conversation',
    origin,
    closed,
    live: 'idle',
    lastActiveAt: 1,
    unread: false,
    running: [],
    runningTotal: 0,
    finished: [],
    finishedTotal: 0,
    failedTotal: 0
  }
}

describe('openBotChat session identity', () => {
  beforeEach(() => vi.clearAllMocks())

  it.each(['home', 'side'] as const)('reopens the selected closed %s chat', (origin) => {
    openBotChat(bot, chat(origin, true))

    expect(openSession).toHaveBeenCalledExactlyOnceWith(bot, 'selected-history')
    expect(openHome).not.toHaveBeenCalled()
    expect(openHistory).not.toHaveBeenCalled()
  })

  it('keeps the current home chat on the home path', () => {
    openBotChat(bot, chat('home', false))

    expect(openHome).toHaveBeenCalledExactlyOnceWith(bot)
    expect(openSession).not.toHaveBeenCalled()
    expect(openHistory).not.toHaveBeenCalled()
  })

  it('opens an active side chat by its session id', () => {
    openBotChat(bot, chat('side', false))

    expect(openSession).toHaveBeenCalledExactlyOnceWith(bot, 'selected-history')
    expect(openHome).not.toHaveBeenCalled()
    expect(openHistory).not.toHaveBeenCalled()
  })

  it('reports a confirmed missing history instead of silently failing', async () => {
    const result = await openDesktopStructuredSession(
      {
        kind: 'history',
        structuredSession: { sessionId: 'missing-chat', workspaceId: 'folder:bot-home' }
      },
      {
        target: { kind: 'local' },
        deps: {
          ...structuredSessionOpenFeedback,
          activate: () => false,
          tabs: () => [],
          refresh: async () => {},
          locate: async () => ({ location: null, lost: 'chat' }),
          reveal: async () => 'gone'
        }
      }
    )

    expect(result).toMatchObject({ kind: 'failed', failure: { reason: 'gone' } })
    expect(showError).toHaveBeenCalledExactlyOnceWith(
      'This chat is no longer on this host, so it cannot be reopened here.'
    )
    expect(openHistory).not.toHaveBeenCalled()
  })
})
