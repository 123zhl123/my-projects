import { useState } from 'react'
import { Bell, BellOff, Ellipsis, Pencil, Trash2, UsersRound } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { callBotRpc } from '@/lib/bot-hosts'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import { openBotGroupRoom, selectActiveBotGroupRoomId } from '@/lib/bot-group-catalog'
import { botGroupRoomLabel } from '@/lib/bot-group-room-label'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import {
  SidebarDirectoryHeader,
  SidebarDirectoryMore,
  SIDEBAR_DIRECTORY_PAGE_SIZE
} from '@/components/sidebar/SidebarDirectory'
import { WorktreeTitleInlineRename } from '@/components/sidebar/workspace-card/identity/WorktreeTitleInlineRename'
import { getLineageGroupKey } from '../../../../shared/sidebar-list/sections/group-keys'
import type { Bot } from '../../../../shared/bot-types'
import { botGroupRoom, type BotGroup } from '../../../../shared/bots/bot-group'
import type { FolderWorkspace } from '../../../../shared/folder-workspaces/folder-workspace-types'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { BotGroupTopicRow } from './BotGroupTopicRow'
import { BotGroupCreateMenuSlot } from './BotGroupCreateMenuSlot'
import { botErrorMessage } from './bot-presentation'
import { BotNotificationMuteMenuItem, type BotSidebarMenuKind } from './BotSidebarRow'

export function BotGroupRow({
  group,
  home,
  isActive,
  onOpen,
  onManageMembers,
  onDelete,
  dragHandle = false
}: {
  group: BotGroup
  home: FolderWorkspace
  members: readonly Bot[]
  isActive: boolean
  onOpen: () => void
  onManageMembers: () => void
  onDelete: () => void
  dragHandle?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const workspaceId = folderWorkspaceKey(home.id)
  const foldKey = getLineageGroupKey(workspaceId)
  const expanded = useAppStore((s) => !s.collapsedGroups.has(foldKey))
  const toggleCollapsedGroup = useAppStore((s) => s.toggleCollapsedGroup)
  const setWorkspaceUnreadByUser = useAppStore((s) => s.setWorkspaceUnreadByUser)
  const [renaming, setRenaming] = useState(false)
  const actionsLabel = t('bots.row.actions', '{{name}} actions', { name: group.name })
  const menuContent = (kind: BotSidebarMenuKind): React.ReactNode => {
    const Item = kind === 'context' ? ContextMenuItem : DropdownMenuItem
    const Separator = kind === 'context' ? ContextMenuSeparator : DropdownMenuSeparator
    return (
      <>
        <Item onSelect={() => setRenaming(true)}>
          <Pencil className="size-3.5" />
          {t('bots.row.rename', 'Rename')}
        </Item>
        <Item onSelect={onManageMembers}>
          <UsersRound className="size-3.5" />
          {t('bots.groups.manageMembersMenu', 'Manage members…')}
        </Item>
        <Item onSelect={() => setWorkspaceUnreadByUser(workspaceId, !home.isUnread, 'local')}>
          {home.isUnread ? <BellOff className="size-3.5" /> : <Bell className="size-3.5" />}
          {home.isUnread
            ? t('bots.row.markRead', 'Mark Read')
            : t('bots.row.markUnread', 'Mark Unread')}
        </Item>
        <BotNotificationMuteMenuItem workspaceId={workspaceId} kind={kind} />
        <Separator />
        <Item variant="destructive" onSelect={onDelete}>
          <Trash2 className="size-3.5" />
          {t('bots.groups.deleteGroupMenu', 'Delete group…')}
        </Item>
      </>
    )
  }

  return (
    <div className="pb-0.5" data-sidebar-group-directory={group.id}>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div>
            <SidebarDirectoryHeader
              name={
                <WorktreeTitleInlineRename
                  displayName={group.name}
                  renameOnDoubleClick={false}
                  editingPresentation="field"
                  showUnreadEmphasis={home.isUnread}
                  className="text-[13px] font-semibold leading-5"
                  titleWrapper={(title) => title}
                  beginEditing={renaming}
                  onBeginEditingConsumed={() => setRenaming(false)}
                  onRename={async (name) => {
                    try {
                      await callBotRpc(group, 'bots.groups.update', {
                        groupId: group.id,
                        revision: group.revision,
                        name
                      })
                    } catch (error) {
                      throw new Error(botErrorMessage(error))
                    }
                  }}
                />
              }
              icon={UsersRound}
              expanded={expanded}
              onToggle={() => toggleCollapsedGroup(foldKey)}
              dragHandle={dragHandle}
              actions={
                <>
                  <DropdownMenu modal={false}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label={actionsLabel}
                            data-bot-group-directory-menu=""
                          >
                            <Ellipsis className="size-3.5" />
                          </Button>
                        </DropdownMenuTrigger>
                      </TooltipTrigger>
                      <TooltipContent side="bottom">{actionsLabel}</TooltipContent>
                    </Tooltip>
                    <DropdownMenuContent
                      align="end"
                      className="w-52"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {menuContent('dropdown')}
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <BotGroupCreateMenuSlot group={group} onOpen={onOpen} />
                </>
              }
            />
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent>{menuContent('context')}</ContextMenuContent>
      </ContextMenu>
      {expanded ? (
        <BotGroupDirectoryRooms group={group} isActive={isActive} onOpen={onOpen} />
      ) : null}
    </div>
  )
}

function BotGroupDirectoryRooms({
  group,
  isActive,
  onOpen
}: {
  group: BotGroup
  isActive: boolean
  onOpen: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const activeRoomId = useAppStore(selectActiveBotGroupRoomId)
  const [shown, setShown] = useState(SIDEBAR_DIRECTORY_PAGE_SIZE)
  const rooms = [
    {
      id: group.id,
      label: group.homeTitle?.trim() || t('bots.chats.home', 'Home Chat'),
      members: botGroupRoom(group, undefined).members
    },
    ...(group.threads ?? [])
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((thread) => ({
        id: thread.id,
        label: botGroupRoomLabel(group, thread.id),
        members: botGroupRoom(group, thread.id).members
      }))
  ]
  const activeIndex = isActive ? rooms.findIndex((room) => room.id === activeRoomId) : -1
  const visibleCount = Math.max(
    shown,
    Math.ceil((activeIndex + 1) / SIDEBAR_DIRECTORY_PAGE_SIZE) * SIDEBAR_DIRECTORY_PAGE_SIZE
  )
  return (
    <div className="flex min-w-0 flex-col gap-0.5 pl-6" data-bot-group-topics={group.id}>
      {rooms.slice(0, visibleCount).map((room) => (
        <BotGroupTopicRow
          key={room.id}
          group={group}
          room={room}
          current={isActive && activeRoomId === room.id}
          onOpen={() => {
            void openBotGroupRoom(
              group,
              room.id,
              room.id === group.id ? group.homeTitle?.trim() || group.name : room.label
            )
              .then(onOpen)
              .catch((error: unknown) => toast.error(botErrorMessage(error)))
          }}
        />
      ))}
      {visibleCount < rooms.length ? (
        <SidebarDirectoryMore
          onClick={() => setShown(visibleCount + SIDEBAR_DIRECTORY_PAGE_SIZE)}
        />
      ) : null}
    </div>
  )
}
