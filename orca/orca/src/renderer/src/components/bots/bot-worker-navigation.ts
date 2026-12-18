import { readBots, readBotsEnabled } from '@/lib/bot-catalog'
import { useAppStore } from '@/store'
import type { Bot } from '../../../../shared/bot-types'
import type { BotChatTreeRead } from '../../../../shared/bots/bot-chat-tree'
import type { AgentStatusOrchestrationContext } from '../../../../shared/agent-status/contracts/agent-status-types'
import type { OrchestrationSessionWorker } from '../../../../shared/orchestration-session-workers'
import { parseOrcaSessionAddress } from '../../../../shared/agent-session/identity/orca-session-address'
import {
  structuredAgentSessionIdOfTab,
  structuredAgentSessionStatusPaneKey
} from '../../../../shared/agent-session/view/structured-agent-session-tab'
import { parsePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { readCachedBotChatTree } from './use-bot-chat-tree'

export { openBotWorkerInBotView, resolveBotChatIdForWorker } from './bot-worker-view-open'

const MAX_ORCHESTRATION_HOPS = 8

export type BotWorkerTopBarContext = {
  bot: Bot
  chatId: string
  activeDispatchId: string | null
  activeWorkerSessionId: string | null
}

/** Extracts the structured session id from a pane key or `orca_session_id:<id>` handle. */
export function sessionIdFromPaneOrHandle(
  paneKey: string | null | undefined,
  handle: string | null | undefined
): string | null {
  if (paneKey) {
    const parsed = parsePaneKey(paneKey)
    const fromTab = parsed ? structuredAgentSessionIdOfTab(parsed.tabId) : null
    if (fromTab) {
      return fromTab
    }
  }
  return parseOrcaSessionAddress(handle) ?? null
}

/** Walks parent orchestration links to find the root coordinator session that launched a worker. */
export function resolveRootCoordinatorSessionId(
  initial: AgentStatusOrchestrationContext,
  lookupByPaneKey: (paneKey: string) => AgentStatusOrchestrationContext | undefined
): string | null {
  const seen = new Set<string>()
  let current: AgentStatusOrchestrationContext | undefined = initial
  let lastSessionId: string | null = null
  for (let hop = 0; hop < MAX_ORCHESTRATION_HOPS && current; hop += 1) {
    const parentSessionId = sessionIdFromPaneOrHandle(
      current.parentPaneKey,
      current.coordinatorHandle
    )
    if (parentSessionId) {
      lastSessionId = parentSessionId
    }
    const nextPaneKey =
      current.parentPaneKey ??
      (parentSessionId ? structuredAgentSessionStatusPaneKey(parentSessionId) : null)
    if (!nextPaneKey || seen.has(nextPaneKey)) {
      break
    }
    seen.add(nextPaneKey)
    const parentContext = lookupByPaneKey(nextPaneKey)
    if (!parentContext) {
      break
    }
    current = parentContext
  }
  return lastSessionId
}

/** Finds the bot that owns `chatId` (its Home Chat or one of its side chats). */
export function findBotOwningChatSession(
  bots: readonly Bot[],
  chatId: string,
  options: {
    hasTabInBotHome?: (bot: Bot, sessionId: string) => boolean
    readTree?: (bot: Bot) => BotChatTreeRead | null
    lineageBot?: Bot | null
  } = {}
): Bot | null {
  if (!chatId || bots.length === 0) {
    return null
  }
  const byHome = bots.find((bot) => bot.chatSessionId === chatId)
  if (byHome) {
    return byHome
  }
  if (options.hasTabInBotHome) {
    const byTab = bots.find((bot) => options.hasTabInBotHome!(bot, chatId))
    if (byTab) {
      return byTab
    }
  }
  if (options.readTree) {
    const byTree = bots.find((bot) =>
      options.readTree!(bot)?.chats.some(
        (chat) => chat.chatId === chatId || chat.liveSessionId === chatId
      )
    )
    if (byTree) {
      return byTree
    }
  }
  return options.lineageBot ?? null
}

/** Finds the bot owning a live chat session in the renderer store. */
export function findBotForSession(sessionId: string): Bot | null {
  if (!readBotsEnabled() || !sessionId) {
    return null
  }
  const bots = readBots()
  const tabsByWorktree = useAppStore.getState().unifiedTabsByWorktree
  return findBotOwningChatSession(bots, sessionId, {
    hasTabInBotHome: (bot, id) =>
      (tabsByWorktree[folderWorkspaceKey(bot.folderWorkspaceId)] ?? []).some(
        (tab) => tab.contentType === 'agent-session' && tab.entityId === id
      ),
    readTree: (bot) => readCachedBotChatTree(bot)
  })
}

/** Resolves the owning Bot chat context when viewing a worker session outside its Bot's home folder. */
export function resolveBotWorkerTopBarContext(input: {
  worktreeId: string
  activeTab: Pick<Tab, 'id' | 'contentType' | 'entityId'> | undefined
  activePaneKey: string | null
  bots: readonly Bot[]
  activeOrchestration: AgentStatusOrchestrationContext | undefined
  lookupOrchestrationByPaneKey: (paneKey: string) => AgentStatusOrchestrationContext | undefined
  hasTabInBotHome: (bot: Bot, sessionId: string) => boolean
  lineageBot: Bot | null
  readTree: (bot: Bot) => BotChatTreeRead | null
  sessionWorkersByBotSession?: ReadonlyMap<string, readonly OrchestrationSessionWorker[]>
}): BotWorkerTopBarContext | null {
  const { activeTab, activePaneKey, bots, lineageBot, readTree } = input
  if (!activeTab || bots.length === 0) {
    return null
  }
  const isSessionTab = activeTab.contentType === 'agent-session'
  const isTerminalTab = activeTab.contentType === 'terminal'
  if (!isSessionTab && !isTerminalTab) {
    return null
  }
  const activeWorkerSessionId = isSessionTab ? activeTab.entityId : null

  if (input.activeOrchestration) {
    const creatorSessionId = resolveRootCoordinatorSessionId(
      input.activeOrchestration,
      input.lookupOrchestrationByPaneKey
    )
    if (creatorSessionId) {
      const ownerBot = findBotOwningChatSession(bots, creatorSessionId, {
        hasTabInBotHome: input.hasTabInBotHome,
        readTree,
        lineageBot
      })
      if (ownerBot) {
        return {
          bot: ownerBot,
          chatId: creatorSessionId,
          activeDispatchId: input.activeOrchestration.dispatchId,
          activeWorkerSessionId
        }
      }
    }
  }

  if (input.sessionWorkersByBotSession && input.sessionWorkersByBotSession.size > 0) {
    for (const [chatId, workers] of input.sessionWorkersByBotSession) {
      const matched = workers.find(
        (worker) =>
          (activeWorkerSessionId && worker.chatSessionId === activeWorkerSessionId) ||
          (activePaneKey && worker.paneKey === activePaneKey)
      )
      if (matched) {
        const ownerBot = findBotOwningChatSession(bots, chatId, {
          hasTabInBotHome: input.hasTabInBotHome,
          readTree,
          lineageBot
        })
        if (ownerBot) {
          return {
            bot: ownerBot,
            chatId,
            activeDispatchId: matched.dispatchId,
            activeWorkerSessionId
          }
        }
      }
    }
  }

  // Fallback for completed or post-restart workers whose live orchestration entry aged out.
  const candidates = lineageBot ? [lineageBot, ...bots.filter((bot) => bot !== lineageBot)] : bots
  for (const candidate of candidates) {
    const tree = readTree(candidate)
    if (!tree) {
      continue
    }
    for (const chat of tree.chats) {
      const matched = [...chat.running, ...chat.finished].find((worker) =>
        worker.paneKey
          ? activePaneKey === worker.paneKey
          : isSessionTab && worker.worktreeId === input.worktreeId
      )
      if (matched) {
        const chatId = chat.chatId || candidate.chatSessionId || null
        if (chatId) {
          return {
            bot: candidate,
            chatId,
            activeDispatchId: matched.dispatchId ?? null,
            activeWorkerSessionId
          }
        }
      }
    }
    if (isSessionTab) {
      const mappedChatId = tree.workspaceChats[input.worktreeId]
      const chatId = mappedChatId || (candidate === lineageBot ? candidate.chatSessionId : null)
      if (mappedChatId && chatId) {
        return {
          bot: candidate,
          chatId,
          activeDispatchId: null,
          activeWorkerSessionId
        }
      }
    }
  }

  if (lineageBot && isSessionTab && lineageBot.chatSessionId) {
    return {
      bot: lineageBot,
      chatId: lineageBot.chatSessionId,
      activeDispatchId: null,
      activeWorkerSessionId
    }
  }

  return null
}
