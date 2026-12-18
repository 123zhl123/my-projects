// Direct jump from a bot item (list row, detail card, or activity event) to a linked worker's
// live or historical conversation inside the bot's workspace, with graceful fallback when the item's
// source chat is gone.
import { botTarget } from '@/lib/bot-hosts'
import { selectFocusedChatTab } from '@/lib/focused-chat-workers'
import { openOrchestrationWorker } from '@/lib/open-orchestration-worker'
import { useAppStore } from '@/store'
import type { Bot } from '../../../../../shared/bot-types'
import type {
  BotItem,
  BotItemLinkView,
  BotItemWorkerState
} from '../../../../../shared/bots/bot-items'
import type { OrchestrationSessionWorkerState } from '../../../../../shared/orchestration-session-workers'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { botChatViewKey, setBotChatViewMode, type BotChatWorkerSeed } from '../bot-chat-view-mode'
import { openBotSession } from '../bot-session-open'

type DispatchLink = Extract<BotItemLinkView, { kind: 'dispatch' }>

function toSessionWorkerState(state: BotItemWorkerState): OrchestrationSessionWorkerState {
  switch (state) {
    case 'working':
      return 'working'
    case 'completed':
      return 'completed'
    case 'failed':
      return 'failed'
    case 'stopped':
      return 'stopped'
    case 'unknown':
      return 'unverifiable'
    case 'missing':
      return 'completed'
  }
}

export function botItemWorkerSeed(link: DispatchLink): BotChatWorkerSeed {
  const dispatchId = link.latest ?? link.ref
  const summary = link.report?.subject ?? link.reason ?? null
  return {
    dispatchId,
    title: link.title ?? dispatchId,
    state: toSessionWorkerState(link.state),
    agent: link.agent ?? null,
    chatSessionId: link.chatSessionId ?? null,
    worktreeId: link.worktreeId ?? null,
    host: link.host ? 'remote' : 'local',
    summary,
    reportBody: link.report?.body ?? null,
    startedAt: link.startedAt ?? Date.now(),
    settledAt: link.settledAt ?? null
  }
}

/** Opens a linked worker's implementation conversation — live, finished, or released.
 *  Prefers the bot's inline worker view (which preserves full structured chat history and archived
 *  transcripts even after a worker's worktree or terminal is released). */
export function openBotItemWorker(
  bot: Bot,
  chat: Pick<BotItem['chat'], 'id' | 'gone'>,
  link: DispatchLink
): void {
  const seed = botItemWorkerSeed(link)
  const focusedBotChatId =
    selectFocusedChatTab(useAppStore.getState(), folderWorkspaceKey(bot.folderWorkspaceId))
      ?.entityId ?? null
  const hostChatId = chat.gone ? (bot.chatSessionId ?? focusedBotChatId) : chat.id
  if (hostChatId) {
    setBotChatViewMode(botChatViewKey(bot.hostId, bot.id, hostChatId), {
      kind: 'worker',
      dispatchId: seed.dispatchId,
      seed
    })
    openBotSession(bot, hostChatId, { preserveViewMode: true })
    return
  }
  openOrchestrationWorker(
    {
      dispatchId: seed.dispatchId,
      title: seed.title,
      worktreeId: seed.worktreeId,
      chatSessionId: seed.chatSessionId,
      host: seed.host
    },
    botTarget(bot)
  )
}
