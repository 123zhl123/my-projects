// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotItem } from '../../../../../shared/bots/bot-items'
import { makeTestBotItem } from '../../../../../shared/bots/bot-item.test-fixture'

const mocks = vi.hoisted(() => ({
  openBotSession: vi.fn(),
  callRuntimeRpc: vi.fn(),
  openOrchestrationWorker: vi.fn(),
  openWorkerTranscript: vi.fn(),
  sessionWorkers: new Map<string, unknown[]>()
}))

vi.mock('../bot-session-open', () => ({
  openBotSession: mocks.openBotSession
}))

vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({
  callRuntimeRpc: mocks.callRuntimeRpc
}))

vi.mock('@/lib/open-orchestration-worker', () => ({
  openOrchestrationWorker: mocks.openOrchestrationWorker,
  openWorkerTranscript: mocks.openWorkerTranscript
}))

vi.mock('@/lib/orchestration-session-workers', () => ({
  useOrchestrationSessionsWorkers: () => mocks.sessionWorkers
}))

vi.mock('../WorkerActivityRow', () => ({
  useWorkerStop: () => ({ stopping: false, stop: vi.fn() })
}))

vi.mock('../../native-chat/NativeChatView', () => ({
  default: ({ sessionId, agent }: { sessionId: string; agent: string }) => (
    <div data-testid="mock-native-chat" data-session-id={sessionId} data-agent={agent}>
      Structured Chat {sessionId}
    </div>
  )
}))

vi.mock('../../native-chat/composer/editor/native-chat-composer-editor-owner', () => ({
  NativeChatComposerEditorOwner: ({ children }: { children: React.ReactNode }) => <>{children}</>
}))

vi.mock('../../native-chat/host-access/native-chat-host-outage-owner', () => ({
  NativeChatHostOutageOwner: ({ children }: { children: React.ReactNode }) => <>{children}</>
}))

vi.mock('../../native-chat/pane/ownership/native-chat-pane-lifetime', () => ({
  NativeChatPaneLifetime: ({ children }: { children: React.ReactNode }) => <>{children}</>
}))

vi.mock('@/components/ui/activity-portal-container', () => ({
  ActivityPortalContainer: ({ children }: { children: React.ReactNode }) => <>{children}</>
}))

import { botChatViewKey, getBotChatViewMode, setBotChatViewMode } from '../bot-chat-view-mode'
import { BotPrivateWorkerInlineView } from '../BotPrivateWorkerInlineView'
import { BotItemRow } from './BotItemRow'
import { BotItemWorkersCard } from './BotItemWorkersCard'
import { BotItemHeader } from './BotItemHeader'
import { BotItemPaneFrame } from './BotItemPane'
import { openBotItemWorker } from './bot-item-worker-open'

const NOW = Date.parse('2026-12-03T12:00:00Z')

const BOT: Bot = {
  id: 'bot-dev',
  name: 'orca研发 Bot',
  hostId: 'local',
  folder: 'orca-dev',
  folderWorkspaceId: 'w1',
  agent: 'codex',
  avatar: null,
  paused: false,
  permissionMode: 'ask',
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  chatSessionId: 'chat-home',
  linear: null,
  github: null,
  createdAt: 1,
  updatedAt: 1
}

const FINISHED_ITEM: BotItem = makeTestBotItem(28, {
  title: '修复左侧 Agent 分组下会话完成后缺少完成标识',
  status: 'done',
  chat: { id: 'chat-side-1', kind: 'chat', title: '左侧 Agent 分组讨论' },
  links: [
    {
      kind: 'dispatch',
      ref: 'ctx_worker_28',
      latest: null,
      title: '修复左侧 Agent 分组下会话完成后缺少完成标识',
      state: 'completed',
      agent: 'codex',
      chatSessionId: 'worker-session-28',
      worktreeId: 'wt-deleted-28',
      host: null,
      startedAt: NOW - 600_000,
      settledAt: NOW - 60_000,
      report: { subject: '已完成修复并通过单测', body: '详细改动摘要' },
      pr: null
    }
  ],
  lastActivityAt: NOW - 60_000
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  mocks.sessionWorkers = new Map()
  setBotChatViewMode(botChatViewKey(BOT.hostId, BOT.id, 'chat-side-1'), { kind: 'chat' })
})

describe('Bot right panel item list simplicity and detail session jump', () => {
  it('renders closed BotItemRow cleanly as a single item line without Bot chat or Worker tags', () => {
    const onAction = vi.fn()
    render(
      <BotItemRow
        bot={BOT}
        showSessionLinks={false}
        item={FINISHED_ITEM}
        stale={false}
        snoozing={{ snooze: vi.fn(), pick: vi.fn(), dialog: null }}
        unseen={false}
        selected={false}
        selecting={false}
        now={NOW}
        onSelect={vi.fn()}
        onAction={onAction}
      />,
      { wrapper: TooltipProvider }
    )

    expect(document.querySelector('[data-bot-item-chat-jump]')).toBeNull()
    expect(document.querySelector('[data-bot-item-worker-jump]')).toBeNull()
    expect(screen.queryByText('左侧 Agent 分组讨论')).toBeNull()

    const openButton = document.querySelector<HTMLButtonElement>('[data-bot-item-open]')
    expect(openButton?.textContent).toContain('#28')
    expect(openButton?.textContent).toContain('修复左侧 Agent 分组下会话完成后缺少完成标识')
    fireEvent.click(openButton!)
    expect(onAction).toHaveBeenCalledWith(FINISHED_ITEM, { kind: 'open' })
  })

  it('keeps Bot chat and linked Worker jump controls on in-progress BotItemRow', () => {
    const onAction = vi.fn()
    const workingItem: BotItem = {
      ...FINISHED_ITEM,
      status: 'working',
      links: [
        {
          kind: 'dispatch',
          ref: 'ctx_worker_28',
          latest: null,
          title: '正在执行的 Worker',
          state: 'working',
          agent: 'codex',
          chatSessionId: 'worker-session-28',
          worktreeId: 'wt-28',
          host: null,
          startedAt: NOW - 60_000,
          settledAt: null,
          report: null,
          pr: null
        }
      ]
    }
    render(
      <BotItemRow
        bot={BOT}
        showSessionLinks
        item={workingItem}
        stale={false}
        snoozing={{ snooze: vi.fn(), pick: vi.fn(), dialog: null }}
        unseen={false}
        selected={false}
        selecting={false}
        now={NOW}
        onSelect={vi.fn()}
        onAction={onAction}
      />,
      { wrapper: TooltipProvider }
    )

    const chatButton = document.querySelector<HTMLButtonElement>('[data-bot-item-chat-jump]')
    expect(chatButton?.textContent).toContain('左侧 Agent 分组讨论')
    fireEvent.click(chatButton!)
    expect(mocks.openBotSession).toHaveBeenCalledWith(BOT, 'chat-side-1')
    expect(onAction).not.toHaveBeenCalled()

    const workerButton = document.querySelector<HTMLButtonElement>(
      '[data-bot-item-worker-jump="ctx_worker_28"]'
    )
    expect(workerButton?.textContent).toContain('正在执行的 Worker')
    fireEvent.click(workerButton!)
    expect(onAction).not.toHaveBeenCalled()
    expect(mocks.openBotSession).toHaveBeenLastCalledWith(BOT, 'chat-side-1', {
      preserveViewMode: true
    })
  })

  it('renders linked workers in BotItemWorkersCard and opens historical worker on click', () => {
    render(<BotItemWorkersCard bot={BOT} item={FINISHED_ITEM} />, { wrapper: TooltipProvider })
    expect(screen.getByText('关联 Worker')).toBeTruthy()
    expect(screen.getByText(/已完成 · Codex/)).toBeTruthy()

    const card = document.querySelector<HTMLButtonElement>(
      '[data-bot-item-worker-card="ctx_worker_28"] button'
    )
    fireEvent.click(card!)
    expect(mocks.openBotSession).toHaveBeenCalledWith(BOT, 'chat-side-1', {
      preserveViewMode: true
    })
  })

  it('clamps item title to a single truncated line in BotItemHeader', () => {
    render(
      <BotItemHeader
        bot={BOT}
        item={FINISHED_ITEM}
        chatTitle="左侧 Agent 分组讨论"
        deleted={false}
        onStatus={vi.fn()}
        snoozing={{ snooze: vi.fn(), pick: vi.fn(), dialog: null }}
        scrollRef={{ current: null }}
      />,
      { wrapper: TooltipProvider }
    )
    const heading = document.querySelector<HTMLHeadingElement>('[data-bot-item-header-title]')
    expect(heading).toBeTruthy()
    expect(heading?.className).toContain('truncate')
    expect(heading?.className).not.toContain('line-clamp-2')
  })

  it('renders trailing top-right chat jump inside BotItemPaneFrame header', () => {
    const walk = {
      uid: FINISHED_ITEM.uid,
      place: { index: 1, total: 1 },
      pending: false,
      failed: false,
      canStep: () => false,
      open: vi.fn(),
      close: vi.fn(),
      step: vi.fn(),
      retry: vi.fn(),
      markGone: vi.fn()
    }
    render(
      <BotItemPaneFrame
        walk={walk}
        offline={false}
        onBack={vi.fn()}
        trailing={<button data-testid="top-right-chat">主聊天</button>}
      >
        {() => <div>body</div>}
      </BotItemPaneFrame>,
      { wrapper: TooltipProvider }
    )
    expect(screen.getByTestId('top-right-chat')).toBeTruthy()
  })

  it('renders finished/released structured worker inline via seed even when absent from live session list', () => {
    const dispatchLink = FINISHED_ITEM.links[0]!
    if (dispatchLink.kind !== 'dispatch') throw new Error('expected dispatch')
    openBotItemWorker(BOT, FINISHED_ITEM.chat, dispatchLink)
    const mode = getBotChatViewMode(botChatViewKey(BOT.hostId, BOT.id, 'chat-side-1'))
    if (mode.kind !== 'worker') throw new Error('expected worker mode')

    render(
      <BotPrivateWorkerInlineView
        chatId="chat-side-1"
        dispatchId={mode.dispatchId}
        seed={mode.seed}
        target={{ kind: 'local' }}
        fallbackAgent="codex"
        groupId="g1"
        isVisible
        isFocusedGroup
        onBackToChat={vi.fn()}
      />,
      { wrapper: TooltipProvider }
    )

    const chat = screen.getByTestId('mock-native-chat')
    expect(chat.dataset.sessionId).toBe('worker-session-28')
    expect(chat.dataset.agent).toBe('codex')
  })

  it('renders archived transcript viewer for released terminal workers without a chatSessionId', async () => {
    mocks.callRuntimeRpc.mockImplementation(async (_target: unknown, method: string) => {
      if (method === 'orchestration.partyLocation') {
        return { location: null, lost: 'terminal' }
      }
      if (method === 'orchestration.workerRead') {
        return {
          dispatchId: 'ctx_released_term',
          source: 'transcript',
          sourceIdentity: 'src-1',
          provider: 'codex',
          archived: true,
          transcript: {
            messages: [
              {
                id: 'm1',
                role: 'assistant',
                blocks: [{ type: 'text', text: '已完成全部改动并验证通过。' }],
                timestamp: NOW
              }
            ],
            nextCursor: '',
            limited: false,
            returnedMessageCount: 1
          },
          cursor: '',
          status: { worker: 'completed', terminal: 'exited', liveness: 'exited' },
          fallbackReason: null,
          warnings: []
        }
      }
      return null
    })

    render(
      <BotPrivateWorkerInlineView
        chatId="chat-side-1"
        dispatchId="ctx_released_term"
        seed={{
          dispatchId: 'ctx_released_term',
          title: '已释放终端 Worker',
          state: 'completed',
          agent: 'codex',
          chatSessionId: null,
          worktreeId: null,
          host: 'local',
          summary: '已交付完成',
          reportBody: '最终说明正文',
          startedAt: NOW - 10_000,
          settledAt: NOW
        }}
        target={{ kind: 'local' }}
        fallbackAgent="codex"
        groupId="g1"
        isVisible
        isFocusedGroup
        onBackToChat={vi.fn()}
      />,
      { wrapper: TooltipProvider }
    )

    await waitFor(() => {
      expect(screen.getByText('已完成全部改动并验证通过。')).toBeTruthy()
    })
    expect(screen.getByText(/Worker 已释放 · 只读/)).toBeTruthy()
    expect(screen.getByText('已交付完成')).toBeTruthy()
  })
})
