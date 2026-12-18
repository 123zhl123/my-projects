import { useMemo } from 'react'
import { useBots } from '@/lib/bot-catalog'
import { useOrchestrationSessionsWorkers } from '@/lib/orchestration-session-workers'
import { useAppStore } from '@/store'
import { findWorktreeById } from '@/store/github/refresh/worktree-refresh'
import { useAppStoreWithHostStatuses } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import type { Bot } from '../../../../shared/bot-types'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { structuredAgentSessionStatusPaneKey } from '../../../../shared/agent-session/view/structured-agent-session-tab'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { botOfFolders, selectFolderAncestors } from './use-worktree-bot'
import { readCachedBotChatTree, useBotOwnChatTree } from './use-bot-chat-tree'
import { resolveBotWorkerTopBarContext, type BotWorkerTopBarContext } from './bot-worker-navigation'

const NO_FOLDERS = [] as const
const NO_SESSION_IDS: readonly string[] = []
const LOCAL_TARGET = { kind: 'local' } as const

export function useBotWorkerTopBarContext({
  enabled,
  worktreeId,
  activeTab
}: {
  enabled: boolean
  worktreeId: string
  activeTab: Pick<Tab, 'id' | 'contentType' | 'entityId'> | undefined
}): BotWorkerTopBarContext | null {
  const bots = useBots(enabled)
  const activeTerminalLeafId = useAppStore((state) =>
    enabled && activeTab?.contentType === 'terminal'
      ? (state.terminalLayoutsByTabId[activeTab.entityId]?.activeLeafId ??
        state.terminalLayoutsByTabId[activeTab.id]?.activeLeafId ??
        null)
      : null
  )
  const activePaneKey = useMemo(() => {
    if (!enabled || !activeTab) {
      return null
    }
    if (activeTab.contentType === 'agent-session') {
      return structuredAgentSessionStatusPaneKey(activeTab.entityId)
    }
    if (activeTab.contentType === 'terminal' && activeTerminalLeafId) {
      return `${activeTab.id}:${activeTerminalLeafId}`
    }
    return null
  }, [enabled, activeTab, activeTerminalLeafId])

  const activeOrchestration = useAppStore((state) => {
    if (!enabled || !activePaneKey) {
      return undefined
    }
    return (
      state.runtimeAgentOrchestrationByPaneKey[activePaneKey] ??
      state.agentStatusByPaneKey.get(activePaneKey)?.orchestration
    )
  })

  const lineageFolders = useAppStoreWithHostStatuses((state, statuses) => {
    if (!enabled) {
      return NO_FOLDERS
    }
    const worktree = findWorktreeById(state, worktreeId)
    if (!worktree) {
      return NO_FOLDERS
    }
    return selectFolderAncestors(state, statuses, worktree)
  })
  const lineageBot = useMemo(
    () => (enabled ? botOfFolders(lineageFolders, bots) : null),
    [enabled, lineageFolders, bots]
  )
  const lineageTree = useBotOwnChatTree(enabled ? lineageBot : null)

  const syncContext = useMemo(() => {
    if (!enabled || !activeTab || bots.length === 0) {
      return null
    }
    const state = useAppStore.getState()
    const readTree = (bot: Bot) => {
      if (lineageBot && bot.id === lineageBot.id && bot.hostId === lineageBot.hostId) {
        return { chats: lineageTree.chats, workspaceChats: lineageTree.workspaceChats }
      }
      return readCachedBotChatTree(bot)
    }
    return resolveBotWorkerTopBarContext({
      worktreeId,
      activeTab,
      activePaneKey,
      bots,
      activeOrchestration,
      lookupOrchestrationByPaneKey: (paneKey) =>
        state.runtimeAgentOrchestrationByPaneKey[paneKey] ??
        state.agentStatusByPaneKey.get(paneKey)?.orchestration,
      hasTabInBotHome: (bot, sessionId) =>
        (state.unifiedTabsByWorktree[folderWorkspaceKey(bot.folderWorkspaceId)] ?? []).some(
          (tab) => tab.contentType === 'agent-session' && tab.entityId === sessionId
        ),
      lineageBot,
      readTree
    })
  }, [
    enabled,
    worktreeId,
    activeTab,
    activePaneKey,
    bots,
    activeOrchestration,
    lineageBot,
    lineageTree.chats,
    lineageTree.workspaceChats
  ])

  // When a historical/completed worker's live orchestration entry has aged out and its bot's chat tree
  // has not been cached yet, query local bots' session workers so direct worktree entry still resolves.
  const fallbackSessionIds = useMemo(() => {
    if (
      !enabled ||
      syncContext ||
      !activeTab ||
      (activeTab.contentType !== 'agent-session' && activeTab.contentType !== 'terminal') ||
      bots.length === 0
    ) {
      return NO_SESSION_IDS
    }
    const tabsByWorktree = useAppStore.getState().unifiedTabsByWorktree
    const ids = new Set<string>()
    for (const bot of bots) {
      if (bot.hostId !== LOCAL_EXECUTION_HOST_ID) {
        continue
      }
      if (bot.chatSessionId) {
        ids.add(bot.chatSessionId)
      }
      const homeTabs = tabsByWorktree[folderWorkspaceKey(bot.folderWorkspaceId)]
      if (homeTabs) {
        for (const tab of homeTabs) {
          if (tab.contentType === 'agent-session' && tab.entityId) {
            ids.add(tab.entityId)
          }
        }
      }
      const cached = readCachedBotChatTree(bot)
      if (cached) {
        for (const chat of cached.chats) {
          if (chat.chatId) {
            ids.add(chat.chatId)
          }
        }
      }
    }
    return ids.size > 0 ? [...ids] : NO_SESSION_IDS
  }, [enabled, syncContext, activeTab, bots])

  const fallbackWorkersBySession = useOrchestrationSessionsWorkers(
    LOCAL_TARGET,
    fallbackSessionIds,
    { visible: fallbackSessionIds.length > 0 }
  )

  return useMemo(() => {
    if (syncContext) {
      return syncContext
    }
    if (!enabled || !activeTab || bots.length === 0 || fallbackWorkersBySession.size === 0) {
      return null
    }
    const state = useAppStore.getState()
    const readTree = (bot: Bot) => {
      if (lineageBot && bot.id === lineageBot.id && bot.hostId === lineageBot.hostId) {
        return { chats: lineageTree.chats, workspaceChats: lineageTree.workspaceChats }
      }
      return readCachedBotChatTree(bot)
    }
    return resolveBotWorkerTopBarContext({
      worktreeId,
      activeTab,
      activePaneKey,
      bots,
      activeOrchestration,
      lookupOrchestrationByPaneKey: (paneKey) =>
        state.runtimeAgentOrchestrationByPaneKey[paneKey] ??
        state.agentStatusByPaneKey.get(paneKey)?.orchestration,
      hasTabInBotHome: (bot, sessionId) =>
        (state.unifiedTabsByWorktree[folderWorkspaceKey(bot.folderWorkspaceId)] ?? []).some(
          (tab) => tab.contentType === 'agent-session' && tab.entityId === sessionId
        ),
      lineageBot,
      readTree,
      sessionWorkersByBotSession: fallbackWorkersBySession
    })
  }, [
    syncContext,
    enabled,
    worktreeId,
    activeTab,
    activePaneKey,
    bots,
    activeOrchestration,
    lineageBot,
    lineageTree.chats,
    lineageTree.workspaceChats,
    fallbackWorkersBySession
  ])
}
