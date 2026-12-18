import { describe, expect, it } from 'vitest'
import type { Bot } from '../../../../shared/bot-types'
import type { BotChatTreeRead } from '../../../../shared/bots/bot-chat-tree'
import type { AgentStatusOrchestrationContext } from '../../../../shared/agent-status/contracts/agent-status-types'
import type { OrchestrationSessionWorker } from '../../../../shared/orchestration-session-workers'
import { structuredAgentSessionStatusPaneKey } from '../../../../shared/agent-session/view/structured-agent-session-tab'
import {
  resolveBotWorkerTopBarContext,
  resolveRootCoordinatorSessionId
} from './bot-worker-navigation'
import { deduplicateSessionWorkerTabs, resolveWorkerTabForSelection } from './BotPrivateChatTabs'

const BOT_HOME_SESSION = '00000000-0000-4000-8000-000000000010'
const BOT_SIDE_SESSION = '00000000-0000-4000-8000-000000000011'
const WORKER_SESSION = '00000000-0000-4000-8000-000000000020'
const SUBWORKER_SESSION = '00000000-0000-4000-8000-000000000021'

const bot = {
  id: 'bot-orca',
  name: 'orca研发 Bot',
  hostId: 'local',
  folder: 'orca-bot',
  folderWorkspaceId: 'folder-orca-bot',
  chatSessionId: BOT_HOME_SESSION,
  agent: 'codex',
  avatar: null,
  createdAt: 1,
  updatedAt: 1
} as Bot

describe('bot-centered worker top bar resolution', () => {
  it('walks nested worker orchestration chains back to the root Bot chat session', () => {
    const workerPane = structuredAgentSessionStatusPaneKey(WORKER_SESSION)
    const botPane = structuredAgentSessionStatusPaneKey(BOT_HOME_SESSION)
    const byPane: Record<string, AgentStatusOrchestrationContext> = {
      [workerPane]: {
        taskId: 'task-1',
        dispatchId: 'ctx-1',
        parentPaneKey: botPane,
        coordinatorHandle: `orca_session_id:${BOT_HOME_SESSION}`
      }
    }
    const subworkerCtx: AgentStatusOrchestrationContext = {
      taskId: 'task-2',
      dispatchId: 'ctx-2',
      parentPaneKey: workerPane,
      coordinatorHandle: `orca_session_id:${WORKER_SESSION}`
    }
    expect(resolveRootCoordinatorSessionId(subworkerCtx, (pane) => byPane[pane])).toBe(
      BOT_HOME_SESSION
    )
  })

  it('resolves live workers launched from either Home Chat or a Bot side chat', () => {
    const workerPane = structuredAgentSessionStatusPaneKey(WORKER_SESSION)
    const sidePane = structuredAgentSessionStatusPaneKey(BOT_SIDE_SESSION)
    const resolved = resolveBotWorkerTopBarContext({
      worktreeId: 'wt-worker-1',
      activeTab: { id: 'tab-w', contentType: 'agent-session', entityId: WORKER_SESSION },
      activePaneKey: workerPane,
      bots: [bot],
      activeOrchestration: {
        taskId: 'task-side',
        dispatchId: 'ctx-side',
        parentPaneKey: sidePane,
        coordinatorHandle: `orca_session_id:${BOT_SIDE_SESSION}`
      },
      lookupOrchestrationByPaneKey: () => undefined,
      hasTabInBotHome: (candidate, sessionId) =>
        candidate.id === bot.id && sessionId === BOT_SIDE_SESSION,
      lineageBot: null,
      readTree: () => null
    })
    expect(resolved).toEqual({
      bot,
      chatId: BOT_SIDE_SESSION,
      activeDispatchId: 'ctx-side',
      activeWorkerSessionId: WORKER_SESSION
    })
  })

  it('falls back to bot chat tree / lineage when a completed worker has no live orchestration', () => {
    const workerPane = structuredAgentSessionStatusPaneKey(WORKER_SESSION)
    const tree: BotChatTreeRead = {
      chats: [
        {
          chatId: BOT_HOME_SESSION,
          title: 'Home Chat',
          origin: 'home',
          live: 'idle',
          lastActiveAt: 10,
          unread: false,
          closed: false,
          running: [],
          runningTotal: 0,
          finished: [
            {
              key: 'dispatch:ctx-done',
              title: 'Done worker',
              state: 'done',
              startedAt: 5,
              settledAt: 10,
              worktreeId: 'wt-done',
              paneKey: workerPane,
              dispatchId: 'ctx-done'
            }
          ],
          finishedTotal: 1,
          failedTotal: 0
        }
      ],
      workspaceChats: { 'wt-done': BOT_HOME_SESSION }
    }
    const resolved = resolveBotWorkerTopBarContext({
      worktreeId: 'wt-done',
      activeTab: { id: 'tab-done', contentType: 'agent-session', entityId: WORKER_SESSION },
      activePaneKey: workerPane,
      bots: [bot],
      activeOrchestration: undefined,
      lookupOrchestrationByPaneKey: () => undefined,
      hasTabInBotHome: () => false,
      lineageBot: bot,
      readTree: () => tree
    })
    expect(resolved).toEqual({
      bot,
      chatId: BOT_HOME_SESSION,
      activeDispatchId: 'ctx-done',
      activeWorkerSessionId: WORKER_SESSION
    })
  })

  it('returns null for ordinary non-bot worktrees and non-session editor tabs', () => {
    expect(
      resolveBotWorkerTopBarContext({
        worktreeId: 'wt-normal',
        activeTab: { id: 'tab-1', contentType: 'agent-session', entityId: SUBWORKER_SESSION },
        activePaneKey: structuredAgentSessionStatusPaneKey(SUBWORKER_SESSION),
        bots: [bot],
        activeOrchestration: undefined,
        lookupOrchestrationByPaneKey: () => undefined,
        hasTabInBotHome: () => false,
        lineageBot: null,
        readTree: () => null
      })
    ).toBeNull()

    expect(
      resolveBotWorkerTopBarContext({
        worktreeId: 'wt-worker-1',
        activeTab: { id: 'tab-file', contentType: 'editor', entityId: 'README.md' },
        activePaneKey: null,
        bots: [bot],
        activeOrchestration: undefined,
        lookupOrchestrationByPaneKey: () => undefined,
        hasTabInBotHome: () => false,
        lineageBot: bot,
        readTree: () => null
      })
    ).toBeNull()
  })

  it('maps superseded follow-up dispatch ids to the deduplicated worker tab', () => {
    const raw: OrchestrationSessionWorker[] = [
      {
        taskId: 'task-1',
        runId: 'run-1',
        dispatchId: 'ctx-first',
        title: 'First task',
        agent: 'antigravity',
        state: 'completed',
        activity: undefined,
        pendingQuestion: false,
        liveness: 'live',
        host: 'local',
        worktreeId: 'wt-1',
        address: null,
        paneKey: null,
        chatSessionId: WORKER_SESSION,
        startedAt: 100,
        settledAt: 200,
        summary: null
      },
      {
        taskId: 'task-2',
        runId: 'run-1',
        dispatchId: 'ctx-followup',
        title: 'Follow-up task',
        agent: 'antigravity',
        state: 'working',
        activity: undefined,
        pendingQuestion: false,
        liveness: 'live',
        host: 'local',
        worktreeId: 'wt-1',
        address: null,
        paneKey: null,
        chatSessionId: WORKER_SESSION,
        startedAt: 300,
        settledAt: null,
        summary: null
      }
    ]
    const deduped = deduplicateSessionWorkerTabs(raw)
    expect(deduped).toHaveLength(1)
    expect(deduped[0].dispatchId).toBe('ctx-followup')
    expect(resolveWorkerTabForSelection(deduped, raw, 'ctx-first')?.dispatchId).toBe('ctx-followup')
    expect(resolveWorkerTabForSelection(deduped, raw, null, WORKER_SESSION)?.dispatchId).toBe(
      'ctx-followup'
    )
  })

  it('resolves aged-out completed workers via sessionWorkersByBotSession without cached chat tree', () => {
    const historicalWorker: OrchestrationSessionWorker = {
      taskId: 'task-old',
      runId: 'run-old',
      dispatchId: 'ctx-old',
      title: 'Historical completed worker',
      agent: 'codex',
      state: 'completed',
      activity: undefined,
      pendingQuestion: false,
      liveness: 'exited',
      host: 'local',
      worktreeId: 'wt-repo-feature',
      address: null,
      paneKey: null,
      chatSessionId: WORKER_SESSION,
      startedAt: 100,
      settledAt: 200,
      summary: null
    }
    const resolved = resolveBotWorkerTopBarContext({
      worktreeId: 'wt-repo-feature',
      activeTab: { id: 'tab-old', contentType: 'agent-session', entityId: WORKER_SESSION },
      activePaneKey: structuredAgentSessionStatusPaneKey(WORKER_SESSION),
      bots: [bot],
      activeOrchestration: undefined,
      lookupOrchestrationByPaneKey: () => undefined,
      hasTabInBotHome: () => false,
      lineageBot: null,
      readTree: () => null,
      sessionWorkersByBotSession: new Map([[BOT_HOME_SESSION, [historicalWorker]]])
    })
    expect(resolved).toEqual({
      bot,
      chatId: BOT_HOME_SESSION,
      activeDispatchId: 'ctx-old',
      activeWorkerSessionId: WORKER_SESSION
    })
  })

  it('does not hijack an unrelated manual chat tab in a worktree when paneKey does not match', () => {
    const workerPane = structuredAgentSessionStatusPaneKey(WORKER_SESSION)
    const manualSession = '00000000-0000-4000-8000-000000000099'
    const tree: BotChatTreeRead = {
      chats: [
        {
          chatId: BOT_HOME_SESSION,
          title: 'Home Chat',
          origin: 'home',
          live: 'idle',
          lastActiveAt: 10,
          unread: false,
          closed: false,
          running: [],
          runningTotal: 0,
          finished: [
            {
              key: 'dispatch:ctx-done',
              title: 'Done worker',
              state: 'done',
              startedAt: 5,
              settledAt: 10,
              worktreeId: 'wt-repo-shared',
              paneKey: workerPane,
              dispatchId: 'ctx-done'
            }
          ],
          finishedTotal: 1,
          failedTotal: 0
        }
      ],
      workspaceChats: {}
    }
    expect(
      resolveBotWorkerTopBarContext({
        worktreeId: 'wt-repo-shared',
        activeTab: { id: 'tab-manual', contentType: 'agent-session', entityId: manualSession },
        activePaneKey: structuredAgentSessionStatusPaneKey(manualSession),
        bots: [bot],
        activeOrchestration: undefined,
        lookupOrchestrationByPaneKey: () => undefined,
        hasTabInBotHome: () => false,
        lineageBot: null,
        readTree: () => tree
      })
    ).toBeNull()
  })
})
