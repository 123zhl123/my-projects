import { useEffect, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store'
import { selectFrontTab } from '@/store/slices/tabs/active-tab-selection'
import {
  SidebarDirectoryMore,
  SIDEBAR_DIRECTORY_PAGE_SIZE
} from '@/components/sidebar/SidebarDirectory'
import StatusIndicator from '@/components/sidebar/workspace-card/surface/StatusIndicator'
import type { Bot } from '../../../../shared/bot-types'
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'
import { isBotGroupMemberSession } from '../../../../shared/bots/bot-group'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { useBotOwnChatTree } from './use-bot-chat-tree'
import { useBotsRevealRequest, useBotsRevealSettle } from './bots-sidebar-reveal-context'
import { botSidebarEntryKey } from './bot-sidebar-entry-keys'
import { BotChatContextMenu, BotChatMoreButton } from './BotChatRowMenu'
import { botChatDisplayTitle } from './bot-chat-display-title'
import { openBotChat } from './BotChatTreeGroup'
import { botChatViewKey, setBotChatViewMode } from './bot-chat-view-mode'

export function BotDirectoryChats({
  bot,
  createdChatId,
  onOpen
}: {
  bot: Bot
  createdChatId: string | null
  onOpen: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const tree = useBotOwnChatTree(bot)
  const entryKey = botSidebarEntryKey(bot)
  const reveal = useBotsRevealRequest(entryKey)
  const [shown, setShown] = useState(SIDEBAR_DIRECTORY_PAGE_SIZE)
  const activeChatId = useAppStore((state) => {
    if (
      (state.activeWorkspaceKey ?? state.activeWorktreeId) !==
      folderWorkspaceKey(bot.folderWorkspaceId)
    ) {
      return null
    }
    const tab = selectFrontTab(state)
    return tab?.contentType === 'agent-session' ? tab.entityId : null
  })
  const retry = tree.retry
  useEffect(() => {
    if (createdChatId) {
      retry()
    }
  }, [createdChatId, retry])
  useBotsRevealSettle(entryKey, tree.state !== 'loading')
  const chats = tree.chats.filter((chat) => !isBotGroupMemberSession(chat.chatId))
  chats.sort(
    (a, b) =>
      Number(b.origin === 'home' && !b.closed) - Number(a.origin === 'home' && !a.closed) ||
      b.lastActiveAt - a.lastActiveAt ||
      a.chatId.localeCompare(b.chatId)
  )
  const revealIndex = reveal?.target.chatId
    ? chats.findIndex((chat) => chat.chatId === reveal.target.chatId)
    : -1
  const activeIndex = chats.findIndex((chat) => chat.chatId === activeChatId)
  const targetIndex = Math.max(revealIndex, activeIndex)
  const visibleCount = Math.max(
    shown,
    Math.ceil((targetIndex + 1) / SIDEBAR_DIRECTORY_PAGE_SIZE) * SIDEBAR_DIRECTORY_PAGE_SIZE
  )
  useEffect(() => {
    if (visibleCount > shown) {
      setShown(visibleCount)
    }
  }, [shown, visibleCount])
  return (
    <div className="flex min-w-0 flex-col gap-0.5 pl-6" data-bot-directory-chats={bot.id}>
      {chats.slice(0, visibleCount).map((chat) => (
        <BotDirectoryChatRow
          key={chat.origin === 'home' && !chat.closed ? 'home' : chat.chatId}
          bot={bot}
          chat={chat}
          current={activeChatId === chat.chatId}
          onOpen={onOpen}
        />
      ))}
      {visibleCount < chats.length ? (
        <SidebarDirectoryMore
          onClick={() => setShown(visibleCount + SIDEBAR_DIRECTORY_PAGE_SIZE)}
        />
      ) : null}
      {tree.refreshFailed || tree.state === 'failed' ? (
        <button
          type="button"
          className="h-8 rounded-lg px-2 text-left text-xs text-muted-foreground hover:bg-sidebar-accent"
          onClick={tree.retry}
        >
          {t('bots.chats.retry', 'Retry loading chats')}
        </button>
      ) : null}
    </div>
  )
}

function BotDirectoryChatRow({
  bot,
  chat,
  current,
  onOpen
}: {
  bot: Bot
  chat: BotChatTreeChat
  current: boolean
  onOpen: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const title = botChatDisplayTitle(t, chat)
  const open = (): void => {
    setBotChatViewMode(botChatViewKey(bot.hostId, bot.id, chat.chatId), { kind: 'chat' })
    openBotChat(bot, chat)
    onOpen()
  }
  return (
    <BotChatContextMenu bot={bot} chat={chat} onOpen={open}>
      <div
        role="button"
        tabIndex={0}
        data-bot-sidebar-chat={chat.chatId}
        data-current={current ? 'true' : undefined}
        aria-current={current ? 'page' : undefined}
        className={cn(
          'group/bot-chat flex h-8 min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2 text-left text-[13px] text-sidebar-foreground outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring',
          current && 'bg-sidebar-accent',
          chat.unread && 'font-medium'
        )}
        onClick={open}
        onKeyDown={(event) => {
          if (
            event.target === event.currentTarget &&
            (event.key === 'Enter' || event.key === ' ')
          ) {
            event.preventDefault()
            open()
          }
        }}
      >
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {chat.live === 'replying' ? (
          <StatusIndicator status="working" />
        ) : chat.live === 'needs-you' ? (
          <span className="size-2.5 shrink-0 rounded-full bg-agent-question" />
        ) : chat.unread ? (
          <StatusIndicator status="done" showTooltip={false} />
        ) : null}
        <BotChatMoreButton bot={bot} chat={chat} onOpen={open} />
      </div>
    </BotChatContextMenu>
  )
}
