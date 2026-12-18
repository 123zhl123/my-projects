import { Map as MapIcon, MessageSquare } from 'lucide-react'
import { toast } from 'sonner'
import { openBotGroupRoom } from '@/lib/bot-group-catalog'
import { botGroupRoomLabel } from '@/lib/bot-group-room-label'
import { useTranslate } from '@/i18n/use-translate'
import { findBotGroupRoom, type BotGroup } from '../../../../shared/bots/bot-group'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { botGroupRoomTabs } from '../../../../shared/bots/bot-group-room-tabs'
import {
  groupMessageMapKey,
  openMessageMap,
  useMessageMapRequest
} from './message-map/message-map-open'
import { BotTopTabButton, BotTopTabRail } from './BotTopTabBar'

export function BotGroupChatTab({
  group,
  tabs,
  activeTabId,
  editorGroupId
}: {
  group: BotGroup
  tabs: readonly Tab[]
  activeTabId: string | null | undefined
  editorGroupId: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const activeMapRequest = useMessageMapRequest()
  const activeTab = tabs.find((tab) => tab.groupId === editorGroupId && tab.id === activeTabId)
  const rooms = botGroupRoomTabs(tabs, editorGroupId)
  const roomTab =
    rooms.find((tab) => tab.id === activeTabId) ??
    rooms.toSorted((a, b) => (b.lastFocusedAt ?? b.createdAt) - (a.lastFocusedAt ?? a.createdAt))[0]
  const place = roomTab ? findBotGroupRoom([group], roomTab.entityId) : null
  const roomId = place?.threadId ?? group.id
  if (!roomTab) {
    return null
  }
  const onRoomTab = activeTab?.contentType === 'room' && activeTab.entityId === roomId
  const roomLabel = botGroupRoomLabel(group, place?.threadId)
  const mapKey = groupMessageMapKey(group.hostId, group.id, place?.threadId)
  const mapOpened = activeMapRequest?.key === mapKey

  const activateRoom = (): void => {
    if (!onRoomTab) {
      void openBotGroupRoom(group, roomId, roomLabel).catch((error: unknown) =>
        toast.error(String(error))
      )
    }
  }

  return (
    <BotTopTabRail className="shrink-0 pr-1.5">
      <BotTopTabButton
        data-bot-group-chat-tab={group.id}
        active={onRoomTab}
        icon={<MessageSquare className="size-3.5" />}
        label={t('bots.groups.chatTab', '群聊')}
        tooltip={place?.threadId ? `当前话题：${roomLabel}` : undefined}
        onClick={activateRoom}
      />
      <BotTopTabButton
        data-bot-group-map-tab={group.id}
        active={false}
        opened={mapOpened}
        aria-label="消息地图"
        icon={<MapIcon className="size-3.5" />}
        label="消息地图"
        trailing={
          mapOpened ? (
            <span className="size-1.5 rounded-full bg-activity-bar-indicator" aria-hidden />
          ) : undefined
        }
        tooltip="在独立窗口中查看群聊消息传递链路（可拖离客户端）"
        onClick={() => openMessageMap(group, place?.threadId, roomLabel)}
      />
    </BotTopTabRail>
  )
}
