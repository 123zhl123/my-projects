import { openDesktopStructuredSession } from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import { cancelPendingBotThreadOpen } from '@/lib/agent-session/open/bot-thread-open-lifecycle'
import { targetBotChatLatest } from '@/lib/agent-session/open/bot-link-item-target'
import { openBotGroupRoom } from '@/lib/bot-group-catalog'
import { readBotGroups } from '@/lib/bot-group-catalog-snapshot'
import { botGroupRoomOfRow } from '@/lib/bot-group-room-history'
import { botTarget, callBotRpc } from '@/lib/bot-hosts'
import { selectFocusedChatTab } from '@/lib/focused-chat-workers'
import { useAppStore } from '@/store'
import { requestNativeChatComposerFocus } from '@/components/native-chat/composer/focus/native-chat-composer-focus-intent'
import type { Bot } from '../../../../shared/bot-types'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { botChatViewKey, setBotChatViewMode } from './bot-chat-view-mode'

export type OpenBotSessionOptions = {
  preserveViewMode?: boolean
  /** Invoked right before workspace presentation with the canonical session id actually opened. */
  onOpened?: (openedSessionId: string) => void
}

async function activate(
  bot: Bot,
  sessionId: string,
  onOpened?: (openedSessionId: string) => void
): Promise<string | null> {
  const structuredSession = {
    sessionId,
    workspaceId: folderWorkspaceKey(bot.folderWorkspaceId)
  }
  const room = botGroupRoomOfRow(readBotGroups(), { structuredSession })
  if (room) {
    cancelPendingBotThreadOpen()
    await openBotGroupRoom(room.group, room.roomId, room.label)
    return sessionId
  }
  let notified = false
  const notifyOpened = (openedSessionId: string): void => {
    if (!notified) {
      notified = true
      onOpened?.(openedSessionId)
    }
  }
  const result = await openDesktopStructuredSession(
    { kind: 'history', structuredSession },
    {
      target: botTarget(bot),
      retry: 'open',
      onBeforePresent: (openResult) => {
        if (openResult.kind === 'opened') {
          notifyOpened(openResult.tab.sessionId)
        }
      }
    }
  )
  if (result.kind === 'opened') {
    notifyOpened(result.tab.sessionId)
    return result.tab.sessionId
  }
  return null
}

/** Opening a chat without a tab reveals it, which marks its thread seen; activating its open tab here
 *  doesn't, so this says so. An older host has no such method and keeps the thread new. */
async function markSeen(bot: Bot, sessionIds: string[]): Promise<void> {
  if (sessionIds.length > 0) {
    await callBotRpc(bot, 'bots.chats.seen', { sessionIds }).catch(() => undefined)
  }
}

/** The chat's tab when it is the one on screen, where activating it again would change nothing. */
function shownChatTab(bot: Bot, sessionId: string): { id: string } | null {
  const state = useAppStore.getState()
  const workspaceId = folderWorkspaceKey(bot.folderWorkspaceId)
  if (
    state.activeView !== 'terminal' ||
    (state.activeWorkspaceKey ?? state.activeWorktreeId) !== workspaceId
  ) {
    return null
  }
  const tab = selectFocusedChatTab(state, workspaceId)
  return tab?.entityId === sessionId ? tab : null
}

/** Opens one of the bot's chats as a focused tab; a thread's or a run's gets its tab here. The chat
 *  already on screen goes to its newest output, its composer focused with the usual glow.
 *  By default switches any inline worker view back to the bot chat itself; pass `preserveViewMode`
 *  when opening the chat tab as a host for an inline worker view. */
export function openBotSession(bot: Bot, sessionId: string, options?: OpenBotSessionOptions): void {
  if (!options?.preserveViewMode) {
    setBotChatViewMode(botChatViewKey(bot.hostId, bot.id, sessionId), { kind: 'chat' })
  }
  const shown = shownChatTab(bot, sessionId)
  if (shown) {
    options?.onOpened?.(sessionId)
    if (!options?.preserveViewMode) {
      cancelPendingBotThreadOpen()
      targetBotChatLatest(sessionId)
      requestNativeChatComposerFocus(shown.id, { revealDraft: true })
    }
    return
  }
  void activate(bot, sessionId, options?.onOpened).then((openedSessionId) => {
    if (!openedSessionId) {
      return undefined
    }
    const seenIds = openedSessionId === sessionId ? [sessionId] : [sessionId, openedSessionId]
    return markSeen(bot, seenIds)
  })
}
