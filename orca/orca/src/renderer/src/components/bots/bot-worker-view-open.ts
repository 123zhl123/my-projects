import { useAppStore } from '@/store'
import { selectFrontTab } from '@/store/slices/tabs/active-tab-selection'
import type { Bot } from '../../../../shared/bot-types'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import {
  botChatViewKey,
  getBotChatViewRevision,
  setBotChatViewMode,
  setBotChatViewModeForKeys,
  type BotChatViewMode,
  type BotChatWorkerSeed
} from './bot-chat-view-mode'
import { openBotSession } from './bot-session-open'
import { readCachedBotChatTree } from './use-bot-chat-tree'

function resolveBotChatTargetForWorker(
  bot: Bot,
  dispatchId: string,
  explicitChatId?: string | null
): { resolvedChatId: string; candidateChatIds: string[] } | null {
  const tree = readCachedBotChatTree(bot)
  const explicit = explicitChatId?.trim() || null
  const homeSessionId = bot.chatSessionId?.trim() || null
  const matched = explicit
    ? (tree?.chats.find((chat) => chat.chatId === explicit || chat.liveSessionId === explicit) ??
      (homeSessionId && explicit === homeSessionId
        ? tree?.chats.find((chat) => chat.origin === 'home' && !chat.closed)
        : undefined))
    : dispatchId
      ? tree?.chats.find(
          (chat) =>
            (chat.liveSessionId || chat.chatId) &&
            (chat.running.some((worker) => worker.dispatchId === dispatchId) ||
              chat.finished.some((worker) => worker.dispatchId === dispatchId))
        )
      : undefined
  const candidates = new Set<string>()
  if (matched?.liveSessionId) {
    candidates.add(matched.liveSessionId)
  }
  if (matched?.chatId) {
    candidates.add(matched.chatId)
  }
  if (explicit) {
    candidates.add(explicit)
  }
  if (
    homeSessionId &&
    (!matched || matched.origin === 'home' || matched.closed || explicit === homeSessionId)
  ) {
    candidates.add(homeSessionId)
  }
  const tabs =
    useAppStore.getState().unifiedTabsByWorktree[folderWorkspaceKey(bot.folderWorkspaceId)]
  const openTab = tabs?.find(
    (tab) => tab.contentType === 'agent-session' && candidates.has(tab.entityId)
  )
  const resolvedChatId =
    openTab?.entityId ||
    matched?.liveSessionId ||
    matched?.chatId ||
    explicit ||
    homeSessionId ||
    null
  if (!resolvedChatId) {
    return null
  }
  candidates.add(resolvedChatId)
  return { resolvedChatId, candidateChatIds: [...candidates] }
}

/** Resolves which chat of `bot` launched `dispatchId`, preferring open tab then live/explicit then Home. */
export function resolveBotChatIdForWorker(
  bot: Bot,
  dispatchId: string,
  explicitChatId?: string | null
): string | null {
  return resolveBotChatTargetForWorker(bot, dispatchId, explicitChatId)?.resolvedChatId ?? null
}

/**
 * Opens a bot-owned worker inside its owning Bot chat's centered top-bar view so the top tab strip
 * stays anchored on `[主聊天] [消息地图] | [Workers...]`. Returns false when no owning chat id exists.
 */
export function openBotWorkerInBotView(
  bot: Bot,
  dispatchId: string,
  chatId?: string | null,
  seed?: BotChatWorkerSeed
): boolean {
  const target = resolveBotChatTargetForWorker(bot, dispatchId, chatId)
  if (!target) {
    return false
  }
  const { resolvedChatId, candidateChatIds } = target
  const workerMode: BotChatViewMode = { kind: 'worker', dispatchId, ...(seed ? { seed } : {}) }
  setBotChatViewModeForKeys(
    candidateChatIds.map((candidateId) => botChatViewKey(bot.hostId, bot.id, candidateId)),
    workerMode
  )
  const navRevision = getBotChatViewRevision(bot.hostId, bot.id)
  const state = useAppStore.getState()
  const botWorkspace = folderWorkspaceKey(bot.folderWorkspaceId)
  const frontTab = selectFrontTab(state)
  const alreadyOnBotChat =
    state.activeView === 'terminal' &&
    (state.activeWorkspaceKey ?? state.activeWorktreeId) === botWorkspace &&
    frontTab?.contentType === 'agent-session' &&
    frontTab.entityId === resolvedChatId
  if (!alreadyOnBotChat) {
    openBotSession(bot, resolvedChatId, {
      preserveViewMode: true,
      onOpened: (openedSessionId) => {
        if (getBotChatViewRevision(bot.hostId, bot.id) !== navRevision) {
          return
        }
        setBotChatViewMode(botChatViewKey(bot.hostId, bot.id, openedSessionId), workerMode)
      }
    })
  }
  return true
}
