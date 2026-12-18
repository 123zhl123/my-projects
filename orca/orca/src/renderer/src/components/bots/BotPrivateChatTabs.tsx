import { useEffect, useMemo, type CSSProperties, type ReactNode } from 'react'
import { CircleX, Map as MapIcon, MessageSquare } from 'lucide-react'
import { AgentStateDot } from '@/components/agent/status/AgentStateDot'
import StatusIndicator from '@/components/sidebar/workspace-card/surface/StatusIndicator'
import { useAppStore } from '@/store'
import { botTarget } from '@/lib/bot-hosts'
import {
  structuredAgentSessionOwnerForTab,
  structuredAgentSessionTargetForHost
} from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import {
  isOrchestrationSessionWorkersLoaded,
  useOrchestrationSessionsWorkers
} from '@/lib/orchestration-session-workers'
import type { Bot } from '../../../../shared/bot-types'
import { isBotHomeTab } from '../../../../shared/bots/bot-home-tab'
import {
  sessionWorkerAsksCoordinator,
  sessionWorkerIsRunning,
  type OrchestrationSessionWorker
} from '../../../../shared/orchestration-session-workers'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import {
  botChatViewKey,
  setBotChatViewMode,
  useBotChatViewMode,
  type BotChatWorkerSeed
} from './bot-chat-view-mode'
import { openBotSession } from './bot-session-open'
import type { BotWorkerTopBarContext } from './bot-worker-navigation'
import {
  openPrivateMessageMap,
  privateMessageMapKey,
  useMessageMapRequest
} from './message-map/message-map-open'
import { BotTopTabButton, BotTopTabDivider, BotTopTabRail } from './BotTopTabBar'
import { resolveBotPrivateChatTab } from './bot-private-chat-tab'

const LOCAL_TARGET = { kind: 'local' } as const
const NO_DRAG_STYLE = { WebkitAppRegion: 'no-drag' } as CSSProperties

export function deduplicateSessionWorkerTabs(
  workers: readonly OrchestrationSessionWorker[]
): OrchestrationSessionWorker[] {
  // Group follow-up dispatches sharing the same chatSessionId so a worker stays one tab with its latest state.
  const byKey = new Map<string, { worker: OrchestrationSessionWorker; firstStartedAt: number }>()
  const chronological = [...workers].sort(
    (a, b) => a.startedAt - b.startedAt || a.dispatchId.localeCompare(b.dispatchId)
  )
  for (const worker of chronological) {
    const key = worker.chatSessionId
      ? `session:${worker.chatSessionId}`
      : `dispatch:${worker.dispatchId}`
    const existing = byKey.get(key)
    if (!existing) {
      byKey.set(key, { worker, firstStartedAt: worker.startedAt })
    } else {
      byKey.set(key, { worker, firstStartedAt: existing.firstStartedAt })
    }
  }
  return [...byKey.values()]
    .sort(
      (a, b) =>
        a.firstStartedAt - b.firstStartedAt ||
        a.worker.dispatchId.localeCompare(b.worker.dispatchId)
    )
    .map((entry) => entry.worker)
}

/** Resolves a selected dispatch id (including superseded follow-up dispatches) to its deduplicated tab. */
export function resolveWorkerTabForSelection(
  workers: readonly OrchestrationSessionWorker[],
  rawWorkers: readonly OrchestrationSessionWorker[] | undefined,
  dispatchId: string | null,
  workerSessionId: string | null = null
): OrchestrationSessionWorker | null {
  if (dispatchId) {
    const direct = workers.find((worker) => worker.dispatchId === dispatchId)
    if (direct) {
      return direct
    }
    const rawMatch = rawWorkers?.find((worker) => worker.dispatchId === dispatchId)
    if (rawMatch?.chatSessionId) {
      const byRawSession = workers.find((worker) => worker.chatSessionId === rawMatch.chatSessionId)
      if (byRawSession) {
        return byRawSession
      }
    }
  }
  if (workerSessionId) {
    return workers.find((worker) => worker.chatSessionId === workerSessionId) ?? null
  }
  return null
}

export function workerTabStatusLabel(worker: OrchestrationSessionWorker): string {
  if (worker.pendingQuestion || sessionWorkerAsksCoordinator(worker)) {
    return '等待回复'
  }
  switch (worker.state) {
    case 'working':
      return '运行中'
    case 'unverifiable':
      return '状态未知'
    case 'completed':
      return '已完成'
    case 'failed':
      return '已失败'
    case 'stopped':
      return '已停止'
  }
}

export function WorkerTabStatusIcon({
  worker
}: {
  worker: OrchestrationSessionWorker
}): React.JSX.Element {
  if (worker.pendingQuestion || sessionWorkerAsksCoordinator(worker)) {
    return <span className="block size-2 rounded-full bg-agent-question" aria-hidden />
  }
  if (worker.state === 'working') {
    return <StatusIndicator status="working" showTooltip={false} />
  }
  if (worker.state === 'completed') {
    return <AgentStateDot state="done" size="sm" title={null} />
  }
  if (worker.state === 'failed') {
    return <CircleX className="size-3 text-destructive" aria-hidden />
  }
  if (worker.state === 'unverifiable') {
    return <AgentStateDot state="unverifiable" size="sm" title={null} />
  }
  return <span className="block size-2 rounded-full bg-muted-foreground/45" aria-hidden />
}

export function BotPrivateChatTabs({
  bot,
  tabs,
  activeTabId,
  editorGroupId,
  externalWorker,
  workspaceTabs,
  onActivateChat
}: {
  bot: Bot
  tabs: readonly Tab[]
  activeTabId: string | null | undefined
  editorGroupId: string
  /** Set when viewing a bot-owned worker in its own project worktree outside the bot's home folder. */
  externalWorker?: BotWorkerTopBarContext
  workspaceTabs?: ReactNode
  onActivateChat: (tabId: string) => void
}): React.JSX.Element | null {
  const isExternalWorker = Boolean(externalWorker)
  const groupTabs = tabs.filter((tab) => tab.groupId === editorGroupId)
  const activeTab = groupTabs.find((tab) => tab.id === activeTabId)
  const localChatTab = resolveBotPrivateChatTab(tabs, editorGroupId, activeTabId)

  const externalBotTabLabel = useAppStore((state) => {
    if (!externalWorker) {
      return null
    }
    const homeTabs = state.unifiedTabsByWorktree[folderWorkspaceKey(bot.folderWorkspaceId)]
    const match = homeTabs?.find(
      (tab) => tab.contentType === 'agent-session' && tab.entityId === externalWorker.chatId
    )
    return match?.label?.trim() ?? null
  })

  const owner = useAppStore((state) =>
    !isExternalWorker && localChatTab
      ? structuredAgentSessionOwnerForTab(state, localChatTab)
      : null
  )
  const target = useMemo(
    () =>
      isExternalWorker
        ? botTarget(bot)
        : (structuredAgentSessionTargetForHost(owner) ?? LOCAL_TARGET),
    [isExternalWorker, bot, owner]
  )
  const chatId = externalWorker ? externalWorker.chatId : (localChatTab?.entityId ?? null)
  const sessionIds = useMemo(() => (chatId ? [chatId] : []), [chatId])
  const workersBySession = useOrchestrationSessionsWorkers(target, sessionIds, {
    visible: Boolean(chatId)
  })
  const rawWorkers = chatId ? workersBySession.get(chatId) : undefined
  const workers = useMemo(
    () => (rawWorkers && rawWorkers.length > 0 ? deduplicateSessionWorkerTabs(rawWorkers) : []),
    [rawWorkers]
  )

  const viewKey = chatId ? botChatViewKey(bot.hostId, bot.id, chatId) : null
  const viewMode = useBotChatViewMode(viewKey)
  const activeMapRequest = useMessageMapRequest()

  const seededWorker = useMemo<OrchestrationSessionWorker | null>(() => {
    if (isExternalWorker || viewMode.kind !== 'worker' || !viewMode.seed) {
      return null
    }
    const { seed } = viewMode
    const alreadyListed = workers.some(
      (worker) =>
        worker.dispatchId === viewMode.dispatchId ||
        (seed.chatSessionId !== null && worker.chatSessionId === seed.chatSessionId)
    )
    if (alreadyListed) {
      return null
    }
    return {
      dispatchId: seed.dispatchId,
      taskId: seed.dispatchId,
      runId: '',
      title: seed.title,
      agent: seed.agent,
      state: seed.state,
      liveness: seed.state === 'working' ? 'live' : 'exited',
      host: seed.host,
      worktreeId: seed.worktreeId,
      paneKey: null,
      chatSessionId: seed.chatSessionId,
      summary: seed.summary,
      startedAt: seed.startedAt,
      settledAt: seed.settledAt
    }
  }, [isExternalWorker, viewMode, workers])

  const shownWorkers = useMemo(
    () => (seededWorker ? [...workers, seededWorker] : workers),
    [workers, seededWorker]
  )

  const activeWorkerTab = useMemo(() => {
    if (externalWorker) {
      return resolveWorkerTabForSelection(
        shownWorkers,
        rawWorkers,
        externalWorker.activeDispatchId,
        externalWorker.activeWorkerSessionId
      )
    }
    if (viewMode.kind === 'worker') {
      return resolveWorkerTabForSelection(
        shownWorkers,
        rawWorkers,
        viewMode.dispatchId,
        viewMode.seed?.chatSessionId ?? null
      )
    }
    return null
  }, [externalWorker, viewMode, shownWorkers, rawWorkers])

  // If the selected worker no longer exists in this session's list (after the host feed has actually
  // loaded, and when not opened with a historical seed), recover cleanly to main chat.
  const workersLoaded = chatId ? isOrchestrationSessionWorkersLoaded(target, chatId) : false
  useEffect(() => {
    if (
      !isExternalWorker &&
      viewKey &&
      viewMode.kind === 'worker' &&
      !viewMode.seed &&
      workersLoaded &&
      rawWorkers !== undefined &&
      !activeWorkerTab
    ) {
      setBotChatViewMode(viewKey, { kind: 'chat' })
    }
  }, [isExternalWorker, viewKey, viewMode, workersLoaded, rawWorkers, activeWorkerTab])

  if (!chatId || !viewKey || (!isExternalWorker && !localChatTab)) {
    return null
  }

  const isHome = externalWorker ? chatId === bot.chatSessionId : isBotHomeTab(localChatTab!, bot)
  const chatTitle = isHome
    ? '主聊天'
    : (externalWorker ? externalBotTabLabel : localChatTab?.label?.trim()) || '会话'
  const runningCount = workers.filter(sessionWorkerIsRunning).length
  const mapKey = privateMessageMapKey(bot.hostId, bot.id, chatId)
  const mapOpened = activeMapRequest?.key === mapKey
  const chatTabActive = !isExternalWorker && activeTab?.id === localChatTab?.id
  const mainChatActive = chatTabActive && viewMode.kind === 'chat'

  const activateLocalChat = (): void => {
    if (!isExternalWorker && localChatTab) {
      onActivateChat(localChatTab.id)
    }
  }

  const selectMainChat = (): void => {
    setBotChatViewMode(viewKey, { kind: 'chat' })
    if (isExternalWorker) {
      openBotSession(bot, chatId)
    } else {
      activateLocalChat()
    }
  }

  const selectWorker = (worker: OrchestrationSessionWorker): void => {
    if (isExternalWorker && activeWorkerTab?.dispatchId === worker.dispatchId) {
      return
    }
    const seed: BotChatWorkerSeed = {
      dispatchId: worker.dispatchId,
      title: worker.title,
      state: worker.state,
      agent: worker.agent ?? null,
      chatSessionId: worker.chatSessionId ?? null,
      worktreeId: worker.worktreeId ?? null,
      host: worker.host === 'remote' ? 'remote' : 'local',
      summary: worker.summary ?? null,
      startedAt: worker.startedAt,
      settledAt: worker.settledAt ?? null
    }
    setBotChatViewMode(viewKey, { kind: 'worker', dispatchId: worker.dispatchId, seed })
    activateLocalChat()
    if (isExternalWorker) {
      openBotSession(bot, chatId, {
        preserveViewMode: true,
        onOpened: (openedSessionId) => {
          setBotChatViewMode(botChatViewKey(bot.hostId, bot.id, openedSessionId), {
            kind: 'worker',
            dispatchId: worker.dispatchId,
            seed
          })
        }
      })
    }
  }

  return (
    <BotTopTabRail
      className="@container/bot-private-tabs flex-1"
      data-bot-private-tabs={bot.id}
      data-bot-private-chat-id={chatId}
      data-bot-worker-centered={isExternalWorker ? 'external' : 'inline'}
    >
      <div className="flex shrink-0 items-center gap-1" style={NO_DRAG_STYLE}>
        <BotTopTabButton
          data-bot-private-chat-tab={chatId}
          active={mainChatActive}
          icon={<MessageSquare className="size-3.5" />}
          label="主聊天"
          aria-label="主聊天"
          className="@max-[460px]/bot-private-tabs:[&>span:nth-child(2)]:hidden"
          tooltip={!isHome ? `当前会话：${chatTitle}` : '主聊天'}
          onClick={selectMainChat}
        />
        <BotTopTabButton
          data-bot-private-map-tab={chatId}
          active={false}
          opened={mapOpened}
          icon={<MapIcon className="size-3.5" />}
          label="消息地图"
          aria-label="消息地图"
          className="@max-[460px]/bot-private-tabs:[&>span:nth-child(2)]:hidden"
          trailing={
            mapOpened ? (
              <span className="size-1.5 rounded-full bg-activity-bar-indicator" aria-hidden />
            ) : undefined
          }
          tooltip={
            runningCount > 0
              ? `在独立窗口中查看本会话 Worker 派发与回报链路（${runningCount} 个进行中，可拖离客户端）`
              : '在独立窗口中查看本会话 Worker 派发与回报链路（可拖离客户端）'
          }
          onClick={() => openPrivateMessageMap(bot, chatId, chatTitle)}
        />
      </div>

      {shownWorkers.length > 0 ? (
        <>
          <BotTopTabDivider />
          <div
            data-bot-private-worker-strip={chatId}
            style={NO_DRAG_STYLE}
            className="bot-top-tab-scroller flex h-full min-w-0 flex-1 items-center gap-1 overflow-x-auto overflow-y-hidden pr-1"
          >
            {shownWorkers.map((worker) => {
              const statusLabel = workerTabStatusLabel(worker)
              const active =
                (isExternalWorker || chatTabActive) &&
                activeWorkerTab?.dispatchId === worker.dispatchId
              const startedText = new Date(worker.startedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit'
              })
              return (
                <BotTopTabButton
                  key={worker.dispatchId}
                  data-bot-private-worker-tab={worker.dispatchId}
                  data-worker-state={worker.state}
                  active={active}
                  icon={<WorkerTabStatusIcon worker={worker} />}
                  label={worker.title}
                  className="max-w-[176px]"
                  tooltip={
                    <div className="space-y-0.5 text-left">
                      <p className="font-medium break-words">{worker.title}</p>
                      <p className="text-2xs opacity-80">
                        {[statusLabel, worker.agent ? worker.agent : null, `启动于 ${startedText}`]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  }
                  onClick={() => selectWorker(worker)}
                />
              )
            })}
          </div>
        </>
      ) : null}
      {workspaceTabs ? (
        <>
          <BotTopTabDivider />
          {workspaceTabs}
        </>
      ) : null}
    </BotTopTabRail>
  )
}
