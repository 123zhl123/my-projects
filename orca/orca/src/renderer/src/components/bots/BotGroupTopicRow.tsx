import { useState } from 'react'
import { useAppStore } from '@/store'
import { cn } from '@/lib/class-names'
import { ContextMenu, ContextMenuTrigger, ContextMenuContent } from '@/components/ui/context-menu'
import { useConfirmationDialog } from '@/components/dismiss/confirmation/confirmation-dialog-context'
import { SidebarChatRenameDialog } from '@/components/sidebar/SidebarChatRenameDialog'
import { useTranslate } from '@/i18n/use-translate'
import { deleteBotGroupThread, renameBotGroupRoom } from '@/lib/bot-group-catalog'
import { toast } from 'sonner'
import { botErrorText } from './bot-presentation'
import { ChatMoreButton, ChatRowMenuItems } from './BotChatRowMenu'
import { botGroupRoomSessions } from '@/lib/bot-group-room-sessions'
import { terminalTabHasUnreadActivity } from '../tab-bar/terminal-tabs/terminal-tab-activity-status'
import StatusIndicator from '../sidebar/workspace-card/surface/StatusIndicator'
import { botGroupStatus } from '../../../../shared/bots/bot-group-status'
import type { BotGroup, BotGroupMember } from '../../../../shared/bots/bot-group'

export function BotGroupTopicRow({
  group,
  room,
  current,
  onOpen
}: {
  group: BotGroup
  room: { id: string; label: string; members: BotGroupMember[] }
  current: boolean
  onOpen: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const confirm = useConfirmationDialog()
  const [renaming, setRenaming] = useState(false)
  const onDelete =
    room.id === group.id
      ? undefined
      : async (): Promise<void> => {
          if (
            !(await confirm({
              title: t('bots.groups.deleteChatTitle', 'Delete {{name}}?', { name: room.label }),
              description: t(
                'bots.groups.deleteChatDescription',
                'This topic and its messages will be deleted. Active replies in this topic will stop.'
              ),
              confirmLabel: t('bots.chats.delete', 'Delete chat'),
              confirmVariant: 'destructive'
            }))
          ) {
            return
          }
          try {
            await deleteBotGroupThread(group, room.id)
          } catch (error) {
            toast.error(botErrorText(error))
          }
        }
  const status = useAppStore((s) =>
    botGroupStatus({ members: room.members }, s.agentStatusByPaneKey, Date.now())
  )
  const unread = useAppStore((s) =>
    botGroupRoomSessions(room.id).some((session) =>
      terminalTabHasUnreadActivity({
        terminalTabId: session.id,
        unreadTerminalTabs: s.unreadTerminalTabs,
        unreadAgentCompletionPanes: s.unreadAgentCompletionPanes
      })
    )
  )
  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div
            role="button"
            tabIndex={0}
            data-bot-group-room-id={room.id}
            data-current={current ? 'true' : undefined}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'group/bot-chat flex h-8 min-w-0 items-center gap-2 rounded-lg px-2 text-left text-[13px] outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring',
              current && 'bg-sidebar-accent font-semibold',
              unread ? 'font-medium text-sidebar-foreground' : 'text-sidebar-foreground'
            )}
            onClick={onOpen}
            onKeyDown={(event) => {
              if (
                event.target === event.currentTarget &&
                (event.key === 'Enter' || event.key === ' ')
              ) {
                event.preventDefault()
                onOpen()
              }
            }}
          >
            <span className="min-w-0 flex-1 truncate">{room.label}</span>
            {status ? (
              <StatusIndicator status={status} />
            ) : unread ? (
              <StatusIndicator status="done" showTooltip={false} />
            ) : null}
            <ChatMoreButton>
              <ChatRowMenuItems
                kind="dropdown"
                onOpen={onOpen}
                onRename={() => setRenaming(true)}
                onDelete={onDelete ? () => void onDelete() : undefined}
              />
            </ChatMoreButton>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-44">
          <ChatRowMenuItems
            kind="context"
            onOpen={onOpen}
            onRename={() => setRenaming(true)}
            onDelete={onDelete ? () => void onDelete() : undefined}
          />
        </ContextMenuContent>
      </ContextMenu>
      <SidebarChatRenameDialog
        open={renaming}
        onOpenChange={setRenaming}
        initialTitle={room.label}
        onSubmit={(name) => renameBotGroupRoom(group, room.id, name)}
        formatError={botErrorText}
      />
    </>
  )
}
