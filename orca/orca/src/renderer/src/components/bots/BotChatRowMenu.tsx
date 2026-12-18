// A bot chat row's menu, the same from its ⋯ and a right-click, in the Chats tab and the sidebar:
// Open, Rename, then Delete chat (stopping it when it runs), off with the reason while it can't go.
// The live Home, where the agent's mail and connectors land, has no Delete.
import type React from 'react'
import { useState } from 'react'
import { ArrowUpRight, Ellipsis, Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { MenuItemBlockedReason } from '@/components/ui/menu-item-blocked-reason'
import { SidebarChatRenameDialog } from '@/components/sidebar/SidebarChatRenameDialog'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { callBotRpc } from '@/lib/bot-hosts'
import { openBotChat as ensureBotHomeChat } from '@/lib/bot-catalog'
import {
  useDeleteOrcaChat,
  useOrcaChatDeleteHostReason
} from '@/lib/agent-session/chat-deletion/orca-chat-delete'
import { selectExecutionHostDisplayLabel } from '@/runtime/hosts/display/execution-host-display-label'
import { useRuntimeHostStatusSelector } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import { useAppStore } from '@/store'
import { STRUCTURED_AGENT_SESSION_RENAME_RUNTIME_CAPABILITY } from '../../../../shared/agent-session/capabilities/structured-agent-session-surface-capabilities'
import {
  parseRoutableExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { lastVerifiedRuntimeStatus } from '../../../../shared/remote-runtime/host-status/runtime-host-status'
import type { Bot } from '../../../../shared/bot-types'
import { botChatOffersDelete, type BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'
import { botChatDisplayTitle } from './bot-chat-display-title'
import { refreshBotChatTree } from './use-bot-chat-tree'

type MenuKind = 'dropdown' | 'context'

function useOrcaChatRenameHostReason(hostId: ExecutionHostId): string | null {
  const t = useTranslate()
  const host = parseRoutableExecutionHostId(hostId)
  const environmentId = host?.kind === 'runtime' ? host.environmentId : null
  const label = useAppStore((s) => selectExecutionHostDisplayLabel(s, hostId))
  const lacksRename = useRuntimeHostStatusSelector(environmentId, (entry) => {
    const capabilities = environmentId ? lastVerifiedRuntimeStatus(entry)?.capabilities : null
    return capabilities
      ? !capabilities.includes(STRUCTURED_AGENT_SESSION_RENAME_RUNTIME_CAPABILITY)
      : false
  })
  return lacksRename
    ? t('bots.chats.renameUpdateHost', 'Update {{host}} to rename chats', { host: label })
    : null
}

function BotChatMenuItems({
  bot,
  chat,
  kind,
  onOpen,
  onRename
}: {
  bot: Bot
  chat: BotChatTreeChat
  kind: MenuKind
  onOpen: () => void
  onRename: () => void
}): React.JSX.Element {
  const deleteChat = useDeleteOrcaChat()
  const deleteReason = useOrcaChatDeleteHostReason(bot.hostId)
  const renameReason = useOrcaChatRenameHostReason(bot.hostId)
  return (
    <ChatRowMenuItems
      kind={kind}
      onOpen={onOpen}
      onRename={onRename}
      renameReason={renameReason}
      onDelete={
        botChatOffersDelete(chat)
          ? () => void deleteChat({ hostId: bot.hostId, sessionId: chat.chatId })
          : undefined
      }
      deleteReason={deleteReason}
    />
  )
}

function BotChatRenameDialog({
  bot,
  chat,
  open,
  onOpenChange
}: {
  bot: Bot
  chat: BotChatTreeChat
  open: boolean
  onOpenChange: (open: boolean) => void
}): React.JSX.Element {
  const t = useTranslate()
  const initialTitle = botChatDisplayTitle(t, chat)
  return (
    <SidebarChatRenameDialog
      open={open}
      onOpenChange={onOpenChange}
      initialTitle={initialTitle}
      onSubmit={async (name) => {
        const sessionId =
          chat.liveSessionId ||
          chat.chatId ||
          (chat.origin === 'home' ? await ensureBotHomeChat(bot) : '')
        if (!sessionId) {
          throw new Error('agent_session_identity_required')
        }
        await callBotRpc(bot, 'agentSession.rename', {
          sessionId,
          name
        })
        await refreshBotChatTree(bot)
      }}
    />
  )
}

export function ChatRowMenuItems({
  kind,
  onOpen,
  onRename,
  renameReason = null,
  onDelete,
  deleteReason = null
}: {
  kind: MenuKind
  onOpen: () => void
  onRename?: () => void
  renameReason?: string | null
  onDelete?: () => void
  deleteReason?: string | null
}): React.JSX.Element {
  const t = useTranslate()
  const Item = kind === 'context' ? ContextMenuItem : DropdownMenuItem
  const Separator = kind === 'context' ? ContextMenuSeparator : DropdownMenuSeparator
  return (
    <>
      <Item onSelect={onOpen}>
        <ArrowUpRight className="size-3.5" />
        {t('bots.chats.open', 'Open')}
      </Item>
      {onRename ? (
        <RenameItem
          label={t('bots.chats.rename', 'Rename')}
          reason={renameReason}
          kind={kind}
          onRename={onRename}
        />
      ) : null}
      {onDelete ? (
        <>
          <Separator />
          <DeleteItem
            label={t('bots.chats.delete', 'Delete chat')}
            reason={deleteReason}
            kind={kind}
            onDelete={onDelete}
          />
        </>
      ) : null}
    </>
  )
}

function RenameItem({
  label,
  reason,
  kind,
  onRename
}: {
  label: string
  reason: string | null
  kind: MenuKind
  onRename: () => void
}): React.JSX.Element {
  const Item = kind === 'context' ? ContextMenuItem : DropdownMenuItem
  return (
    <MenuItemBlockedReason
      reason={reason}
      label={label}
      side={kind === 'context' ? 'right' : 'left'}
      render={(blocked) => (
        <Item {...blocked} onSelect={reason ? undefined : onRename}>
          <Pencil className="size-3.5" />
          {label}
        </Item>
      )}
    />
  )
}

function DeleteItem({
  label,
  reason,
  kind,
  onDelete
}: {
  label: string
  reason: string | null
  kind: MenuKind
  onDelete: () => void
}): React.JSX.Element {
  const Item = kind === 'context' ? ContextMenuItem : DropdownMenuItem
  return (
    <MenuItemBlockedReason
      reason={reason}
      label={label}
      side={kind === 'context' ? 'right' : 'left'}
      render={(blocked) => (
        <Item variant="destructive" {...blocked} onSelect={reason ? undefined : onDelete}>
          <Trash2 className="size-3.5" />
          {label}
        </Item>
      )}
    />
  )
}

/** Whether the row offers the menu: a terminal-only run has no chat to rename or delete. */
export function botChatHasMenu(chat: BotChatTreeChat): boolean {
  return !chat.run
}

/** Right-click on the row opens the menu. */
export function BotChatContextMenu({
  bot,
  chat,
  onOpen,
  children
}: {
  bot: Bot
  chat: BotChatTreeChat
  onOpen: () => void
  children: React.ReactElement
}): React.JSX.Element {
  const [renaming, setRenaming] = useState(false)
  if (!botChatHasMenu(chat)) {
    return children
  }
  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
        <ContextMenuContent className="w-44">
          <BotChatMenuItems
            bot={bot}
            chat={chat}
            kind="context"
            onOpen={onOpen}
            onRename={() => setRenaming(true)}
          />
        </ContextMenuContent>
      </ContextMenu>
      <BotChatRenameDialog bot={bot} chat={chat} open={renaming} onOpenChange={setRenaming} />
    </>
  )
}

/** The conversation row's always-visible menu. */
export function BotChatMoreButton({
  bot,
  chat,
  onOpen,
  className
}: {
  bot: Bot
  chat: BotChatTreeChat
  onOpen: () => void
  className?: string
}): React.JSX.Element | null {
  const [renaming, setRenaming] = useState(false)
  if (!botChatHasMenu(chat)) {
    return null
  }
  return (
    <>
      <ChatMoreButton className={className}>
        <BotChatMenuItems
          bot={bot}
          chat={chat}
          kind="dropdown"
          onOpen={onOpen}
          onRename={() => setRenaming(true)}
        />
      </ChatMoreButton>
      <BotChatRenameDialog bot={bot} chat={chat} open={renaming} onOpenChange={setRenaming} />
    </>
  )
}

export function ChatMoreButton({
  children,
  className
}: {
  children: React.ReactNode
  className?: string
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <DropdownMenu modal={false}>
      <span data-chat-menu="" className={cn('shrink-0', className)}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost-on-accent"
            size="icon-xs"
            aria-label={t('bots.chats.actions', 'Chat actions')}
            // Positioned, so it sits over a row's own full-size button.
            className="relative"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <Ellipsis />
          </Button>
        </DropdownMenuTrigger>
      </span>
      {/* React bubbles portal events to the row, which would open the chat on a menu pick. */}
      <DropdownMenuContent
        align="end"
        className="w-44"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
