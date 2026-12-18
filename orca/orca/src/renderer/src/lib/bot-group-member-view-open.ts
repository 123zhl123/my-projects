import { botGroupRoom, type BotGroup } from '../../../shared/bots/bot-group'
import { botGroupMemberViewId } from '../../../shared/bots/bot-group-member-view'
import type { Bot } from '../../../shared/bot-types'
import { callBotRpc } from './bot-hosts'
import { openBotGroupRoom } from './bot-group-catalog'
import { parseBotGroupMemberViewId } from '../../../shared/bots/bot-group-member-view'
import { useAppStore } from '@/store'
import { folderWorkspaceKey } from '../../../shared/workspace/identity/workspace-scope'

export async function openBotGroupMemberView(
  group: BotGroup,
  threadId: string | undefined,
  bot: Bot
): Promise<void> {
  if (group.hostId !== 'local' || bot.hostId !== group.hostId) {
    throw new Error('暂仅支持本机群内会话。')
  }
  const { groups } = await callBotRpc<{ groups: BotGroup[] }>(group, 'bots.groups.list')
  const current = groups.find((current) => current.id === group.id)
  if (!current) {
    throw new Error('群组已不存在。')
  }
  const member = botGroupRoom(current, threadId).members.find((member) => member.botId === bot.id)
  if (!member) {
    throw new Error('此 Bot 已退出当前话题，请刷新成员列表。')
  }
  const existing = useAppStore
    .getState()
    .unifiedTabsByWorktree[folderWorkspaceKey(group.folderWorkspaceId)]?.find((tab) => {
      const ref = tab.contentType === 'room' ? parseBotGroupMemberViewId(tab.entityId) : null
      return (
        ref?.groupId === group.id &&
        ref.threadId === threadId &&
        ref.botId === bot.id &&
        ref.sessionId === member.sessionId
      )
    })
  await openBotGroupRoom(
    group,
    existing?.entityId ??
      botGroupMemberViewId({
        groupId: group.id,
        threadId,
        botId: bot.id,
        sessionId: member.sessionId,
        botName: bot.name,
        agent: bot.agent
      }),
    bot.name
  )
}
