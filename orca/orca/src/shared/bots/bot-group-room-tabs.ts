import type { Tab } from '../workspace-layout/tab-groups/tab-types'
import { parseBotGroupMemberViewId } from './bot-group-member-view'

/** Room navigation belongs to the pane holding the room, not its members' transcript panes. */
export function botGroupRoomTabs(tabs: readonly Tab[], paneId?: string): Tab[] {
  return tabs.filter(
    (tab) =>
      tab.contentType === 'room' &&
      (paneId === undefined || tab.groupId === paneId) &&
      parseBotGroupMemberViewId(tab.entityId) === null
  )
}
