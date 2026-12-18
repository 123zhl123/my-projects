import { useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import { useBots, useBotHomeWorkspaces } from '@/lib/bot-catalog'
import { useBotGroups } from '@/lib/bot-group-list'
import { selectActiveBotGroupRoomId } from '@/lib/bot-group-catalog'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { SidebarSectionHeader } from '@/components/sidebar/SidebarSectionHeader'
import { WorktreeSidebarDropIndicator } from '@/components/sidebar/worktree-list/drag/WorktreeSidebarDropIndicator'
import { BOT_GROUPS_SECTION_KEY } from '../../../../shared/sidebar-list/sections/group-keys'
import { botGroupMemberBots } from '../../../../shared/bots/bot-sidebar-entries'
import { findBotGroupRoom, type BotGroup } from '../../../../shared/bots/bot-group'
import { cn } from '@/lib/class-names'
import { getHostKeyedBotSidebarEntries } from './bot-sidebar-entry-keys'
import { useBotSidebarArrangement } from './use-bot-sidebar-arrangement'
import { useBotSidebarEntryDrag } from './use-bot-sidebar-entry-drag'
import { BotSidebarDragFrame } from './BotSidebarEntry'
import { BotGroupRow } from './BotGroupRow'
import { BotGroupMembersDialog } from './BotGroupMembersDialog'
import { useBotGroupDelete } from './use-bot-group-delete'
import { useBotsSidebarReveal } from './bots-sidebar-reveal'

const NO_BOTS = [] as const
const beforeReveal = (): void => {}

export function SidebarBotGroupsSection({
  onOpenBot
}: {
  onOpenBot: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const bots = useBots()
  const groups = useBotGroups()
  const homes = useBotHomeWorkspaces(NO_BOTS, groups)
  const savedEntries = useMemo(
    () => getHostKeyedBotSidebarEntries(NO_BOTS, groups, homes),
    [groups, homes]
  )
  const entries = useBotSidebarArrangement(savedEntries)
  const collapsed = useAppStore((s) => s.collapsedGroups.has(BOT_GROUPS_SECTION_KEY))
  const toggleCollapsedGroup = useAppStore((s) => s.toggleCollapsedGroup)
  const activeRoomId = useAppStore(selectActiveBotGroupRoomId)
  const activeGroupId = activeRoomId ? findBotGroupRoom(groups, activeRoomId)?.group.id : null
  const deleteGroup = useBotGroupDelete()
  const [editingGroup, setEditingGroup] = useState<BotGroup | 'new' | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const drag = useBotSidebarEntryDrag(entries, listRef)
  const draggable = useAppStore((s) => s.botSidebarView.sortBy === 'manual')
  useBotsSidebarReveal(listRef, !collapsed, savedEntries, beforeReveal, BOT_GROUPS_SECTION_KEY)
  const newGroupLabel = t('bots.groups.newGroup', 'New group')
  return (
    <div className="flex shrink-0 flex-col">
      <SidebarSectionHeader
        title={t('bots.groups.sectionTitle', 'Group chats')}
        sectionId="bot-groups"
        fold={{
          collapsed,
          label: collapsed
            ? t('bots.groups.expandGroups', 'Expand groups')
            : t('bots.groups.collapseGroups', 'Collapse groups'),
          onToggle: () => toggleCollapsedGroup(BOT_GROUPS_SECTION_KEY)
        }}
        actions={
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={newGroupLabel}
                disabled={bots.length < 2}
                onClick={() => setEditingGroup('new')}
              >
                <Plus className="size-3" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" sideOffset={6}>
              {newGroupLabel}
            </TooltipContent>
          </Tooltip>
        }
      />
      <div
        ref={listRef}
        data-bot-sidebar-list=""
        data-bot-groups-list=""
        className={cn(
          'relative flex shrink-0 flex-col px-1 pb-1 [overflow-anchor:none]',
          collapsed && 'hidden'
        )}
      >
        {collapsed ? null : entries.length === 0 ? (
          <p className="px-3 py-2 text-xs text-muted-foreground">
            {t('bots.groups.noGroups', 'No groups yet')}
          </p>
        ) : (
          entries.map((entry, index) =>
            entry.kind === 'group' ? (
              <BotSidebarDragFrame
                key={entry.id}
                id={entry.id}
                drag={
                  draggable
                    ? {
                        index,
                        dragging: drag.state.draggingGroupId === entry.id,
                        settling: drag.state.draggingGroupId !== null,
                        offset: drag.state.previewOffsetsById?.get(entry.id) ?? 0,
                        onPointerDown: (event) => drag.onHandlePointerDown(event, entry.id)
                      }
                    : undefined
                }
              >
                <BotGroupRow
                  group={entry.group}
                  home={entry.home}
                  members={botGroupMemberBots(entry.group, bots)}
                  isActive={activeGroupId === entry.group.id}
                  onOpen={onOpenBot}
                  onManageMembers={() => setEditingGroup(entry.group)}
                  onDelete={() => void deleteGroup(entry.group)}
                  dragHandle={draggable}
                />
              </BotSidebarDragFrame>
            ) : null
          )
        )}
        {drag.state.draggingGroupId !== null && drag.state.dropIndicatorY !== null ? (
          <WorktreeSidebarDropIndicator y={drag.state.dropIndicatorY} />
        ) : null}
      </div>
      {editingGroup ? (
        <BotGroupMembersDialog
          group={editingGroup === 'new' ? undefined : editingGroup}
          onClose={() => setEditingGroup(null)}
        />
      ) : null}
    </div>
  )
}
