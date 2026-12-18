import React, { useState } from 'react'
import { Bell, BellMinus, BellOff, BellRing, Bot, Ellipsis, Pencil } from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { SidebarDirectoryHeader } from '@/components/sidebar/SidebarDirectory'
import { HoverCardContent } from '@/components/ui/hover-card'
import { ActivityThreadHoverCardRoot } from '@/components/activity/thread-preview/activity-thread-hover-card-root'
import { WORKTREE_CARD_SURFACE_CLASS_NAME } from '@/components/sidebar/workspace-card/surface/worktree-card-surface'
import { WorktreeCardNotificationsMutedBadge } from '@/components/sidebar/workspace-card/identity/WorktreeCardNotificationsMutedBadge'
import { WorktreeTitleInlineRename } from '@/components/sidebar/workspace-card/identity/WorktreeTitleInlineRename'
import type { WorktreeStatus } from '../../../../shared/worktree/row-display/worktree-status-rollup'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store'
import StatusIndicator from '@/components/sidebar/workspace-card/surface/StatusIndicator'
import { getWorktreeStatusLabel } from '@/lib/workspace/activity/worktree-status'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import {
  BotAvatarStatusBadge,
  botAvatarBadgeCutout,
  useBotAvatarBadgeSleeping
} from './bot-avatar-status-badge'

export type BotSidebarMenuKind = 'context' | 'dropdown'

type BotSidebarMenuContent = React.ReactNode | ((kind: BotSidebarMenuKind) => React.ReactNode)

/** One row of the Bots section, a bot's or a group's: picture, name and time, then its newest line. */
export type BotSidebarRowProps = {
  /** The row's picture: a bot's avatar, or a group's member faces. */
  avatar: React.ReactNode
  /** Compact avatar shown inside the sidebar directory header instead of the generic Bot icon. */
  directoryAvatar?: React.ReactNode
  name: string
  /** Its home's key: the status and unread mark are the home's. */
  workspaceId: string
  hostId: ExecutionHostId
  /** The avatar shows exceptions and the row's end shows working; healthy states stay unmarked. */
  status: WorktreeStatus | null
  /** Its chat, worker or run stopped on a usage limit while the row is quiet: the corner's tooltip. */
  stopTip?: string | null
  isUnread: boolean
  isActive: boolean
  dimmed?: boolean
  /** Its host is disconnected: Rename and Mark Read/Unread are off, as the caller's items are. */
  actionsDisabled?: boolean
  /** The Bots section's reorder: this row is where a drag starts. */
  dragHandle?: boolean
  /** Set for a row that folds: whether it is unfolded. */
  expanded?: boolean
  onOpen: (event: { detail: number; target: EventTarget; repeat?: boolean }) => void
  onRename: (name: string) => Promise<void>
  /** How long ago its newest line happened. */
  age: string | null
  /** The second line, under the name. */
  line: React.ReactNode
  /** A column after both lines at the row's right edge, such as the fold toggle's strip. Given one,
   *  it shows the row's working state; otherwise the row's end shows it. */
  trailing?: React.ReactNode
  /** What the hover card shows, rendered only while it is open. */
  hoverDetails: (keyboardFocus: boolean) => React.ReactNode
  /** Rename and Mark Read/Unread lead the menu; these follow. */
  menuItems: BotSidebarMenuContent
  menuFooter: BotSidebarMenuContent
  directory?: { expanded: boolean; onToggle: () => void; actions: React.ReactNode }
}

export function BotSidebarRow({
  avatar,
  directoryAvatar,
  name,
  workspaceId,
  hostId,
  status,
  stopTip = null,
  isUnread,
  isActive,
  expanded,
  dimmed = false,
  actionsDisabled = false,
  dragHandle = false,
  onOpen,
  onRename,
  age,
  line,
  trailing = null,
  hoverDetails,
  menuItems,
  menuFooter,
  directory
}: BotSidebarRowProps): React.JSX.Element {
  const t = useTranslate()
  const setWorkspaceUnreadByUser = useAppStore((s) => s.setWorkspaceUnreadByUser)
  const [renameRequested, setRenameRequested] = useState(false)
  const [hoverOpen, setHoverOpen] = useState(false)
  const [keyboardFocus, setKeyboardFocus] = useState(false)
  const toggleUnread = (): void => setWorkspaceUnreadByUser(workspaceId, !isUnread, hostId)
  // Working shows once, at the row's end, where every working row shows it.
  const badgeStatus = status === 'working' ? null : status
  const badge = {
    status: badgeStatus,
    sleeping: useBotAvatarBadgeSleeping(workspaceId, badgeStatus),
    stopTip
  }
  const menuContent = (kind: BotSidebarMenuKind): React.ReactNode => {
    const Item = kind === 'context' ? ContextMenuItem : DropdownMenuItem
    return (
      <>
        <Item disabled={actionsDisabled} onSelect={() => setRenameRequested(true)}>
          <Pencil className="size-3.5" />
          {t('bots.row.rename', 'Rename')}
        </Item>
        {typeof menuItems === 'function' ? menuItems(kind) : menuItems}
        <Item disabled={actionsDisabled} onSelect={toggleUnread}>
          {isUnread ? <BellOff className="size-3.5" /> : <Bell className="size-3.5" />}
          {isUnread ? t('bots.row.markRead', 'Mark Read') : t('bots.row.markUnread', 'Mark Unread')}
        </Item>
        <BotNotificationMuteMenuItem workspaceId={workspaceId} kind={kind} />
        {typeof menuFooter === 'function' ? menuFooter(kind) : menuFooter}
      </>
    )
  }
  if (directory) {
    const actionsLabel = t('bots.row.actions', '{{name}} actions', { name })
    return (
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div data-worktree-card-surface="true" className={dimmed ? 'opacity-60' : undefined}>
            <SidebarDirectoryHeader
              icon={directoryAvatar ? undefined : Bot}
              leading={directoryAvatar}
              expanded={directory.expanded}
              onToggle={directory.onToggle}
              dragHandle={dragHandle}
              name={
                <WorktreeTitleInlineRename
                  displayName={name}
                  renameOnDoubleClick={false}
                  editingPresentation="field"
                  showUnreadEmphasis={isUnread}
                  className="text-[13px] font-semibold leading-5"
                  titleWrapper={(title) => title}
                  onRename={onRename}
                  beginEditing={renameRequested}
                  onBeginEditingConsumed={() => setRenameRequested(false)}
                />
              }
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
                            data-bot-directory-menu=""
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
                  {directory.actions}
                </>
              }
            />
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-52">{menuContent('context')}</ContextMenuContent>
      </ContextMenu>
    )
  }
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          data-worktree-card-surface="true"
          data-worktree-card-active={isActive ? 'primary' : undefined}
          aria-expanded={expanded}
          data-project-group-header-drag-handle={dragHandle ? '' : undefined}
          className={cn(
            WORKTREE_CARD_SURFACE_CLASS_NAME,
            // A two-line workspace card's padding, so bots sit as tight as Projects' rows.
            // A size container: the fold strip slims down in a narrow sidebar.
            'group/bot-row @container/bot-row flex items-center pt-1.25 pb-1.25 pl-1.25',
            !isActive && 'worktree-sidebar-card-hover',
            dimmed && 'opacity-60'
          )}
          onClick={onOpen}
          onContextMenu={() => setHoverOpen(false)}
          // The title is the row's focus stop; its rename input keeps its own keys.
          onKeyDown={(event) => {
            // The unread bell is a button of its own.
            if (event.target instanceof Element && event.target.closest('button')) {
              return
            }
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              onOpen(event)
            }
          }}
        >
          {/* Exceptions sit on the picture's corner, the same in both card styles. */}
          <span className="relative mr-2 shrink-0">
            <span className="flex" style={botAvatarBadgeCutout(badge)}>
              {avatar}
            </span>
            <BotAvatarStatusBadge {...badge} />
          </span>
          {/* Opens on pointer rest like Activity's cards, so sweeping across rows doesn't flash them.
              The trigger runs to the row's end, fold toggle included, so the card always opens past
              the sidebar's edge as a workspace row's does. */}
          <ActivityThreadHoverCardRoot
            open={hoverOpen}
            onOpenChange={setHoverOpen}
            closeDelay={120}
            trigger={
              <div
                className="flex min-w-0 flex-1 gap-1 self-stretch"
                onFocus={(event) => setKeyboardFocus(event.target.matches(':focus-visible'))}
                onBlur={() => setKeyboardFocus(false)}
              >
                <div className="flex min-w-0 flex-1 flex-col justify-center">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <WorktreeTitleInlineRename
                      displayName={name}
                      showUnreadEmphasis={isUnread}
                      dimReadTitle
                      className="text-[13px] leading-5"
                      editingClassName="flex-1"
                      onRename={onRename}
                      // The hover card already shows the full name.
                      titleWrapper={(title) => title}
                      beginEditing={renameRequested}
                      onBeginEditingConsumed={() => setRenameRequested(false)}
                    />
                    <WorktreeCardNotificationsMutedBadge worktreeId={workspaceId} />
                    {age ? (
                      <span className="ml-auto shrink-0 text-3xs leading-none text-muted-foreground tabular-nums">
                        {age}
                      </span>
                    ) : null}
                  </div>
                  {line}
                </div>
                {trailing ?? (status === 'working' ? <BotRowWorkingMark /> : null)}
              </div>
            }
          >
            <HoverCardContent
              side="right"
              align="start"
              sideOffset={8}
              variant="workspace-details"
              // Portal clicks still bubble to the row through React.
              onClick={(event) => event.stopPropagation()}
            >
              {hoverOpen ? hoverDetails(keyboardFocus) : null}
            </HoverCardContent>
          </ActivityThreadHoverCardRoot>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-52">{menuContent('context')}</ContextMenuContent>
    </ContextMenu>
  )
}

/** Mounted only while the context menu is open, so closed rows never subscribe to the mute map. */
export function BotNotificationMuteMenuItem({
  workspaceId,
  kind = 'context'
}: {
  workspaceId: string
  kind?: BotSidebarMenuKind
}): React.JSX.Element {
  const t = useTranslate()
  const notificationsMuted = useAppStore(
    (s) => s.notificationsMutedByWorktree?.[workspaceId] === true
  )
  const toggleWorktreeNotificationsMuted = useAppStore((s) => s.toggleWorktreeNotificationsMuted)
  const Item = kind === 'context' ? ContextMenuItem : DropdownMenuItem
  return (
    <Item onSelect={() => toggleWorktreeNotificationsMuted(workspaceId)}>
      {notificationsMuted ? <BellRing className="size-3.5" /> : <BellMinus className="size-3.5" />}
      {notificationsMuted
        ? t(
            'auto.components.sidebar.WorktreeContextMenu.unmuteNotifications',
            'Unmute Notifications'
          )
        : t('auto.components.sidebar.WorktreeContextMenu.muteNotifications', 'Mute Notifications')}
    </Item>
  )
}

function BotRowWorkingMark(): React.JSX.Element {
  const label = getWorktreeStatusLabel('working')
  return (
    // A chevron-wide slot follows it, so it lines up with the marks on fold rows' strips; a narrow
    // row's slimmer strip ends 2px nearer the edge, so the mark does too.
    <span
      role="img"
      aria-label={label}
      className="flex shrink-0 items-center gap-0.5 can-hover:pointer-fine:@max-[15rem]/bot-row:-mr-0.5"
    >
      <StatusIndicator status="working" showTooltip={false} aria-hidden />
      <span className="size-4" />
    </span>
  )
}
