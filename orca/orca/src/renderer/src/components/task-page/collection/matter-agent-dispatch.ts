import { assertMatterMessageSize, sendMatterToStructuredSession } from './matter-session-send'
import { openMatterAgentSession } from './matter-lightweight-agent-dispatch'
import { toast } from 'sonner'
import { openBotSession } from '@/components/bots/bot-session-open'
import { openBotGroupRoom } from '@/lib/bot-group-catalog'
import { refreshBotHostGroups } from '@/lib/bot-group-list'
import { botGroupRoomLabel } from '@/lib/bot-group-room-label'
import { callBotGroupRpc } from '@/lib/bot-group-rpc'
import { botTarget, callBotRpc } from '@/lib/bot-hosts'
import { useAppStore } from '@/store'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotChatTreeChat } from '../../../../../shared/bots/bot-chat-tree'
import type { BotGroup, BotGroupMessage } from '../../../../../shared/bots/bot-group'
import { createNonSecureContextUuid as createBrowserUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import type { MatterLinkedSession } from '../../../../../shared/work-items/matter-collection-types'

export async function dispatchMatterToBot(input: {
  bot: Bot
  sessionMode: 'new' | 'existing'
  existingChat?: BotChatTreeChat
  modelId?: string
  modelLabel?: string
  effortOptionKey?: string
  effortValue?: string
  effortLabel?: string
  text: string
  fallbackTitle: string
}): Promise<MatterLinkedSession> {
  assertMatterMessageSize(input.text)
  let sessionId: string
  let sessionTitle: string
  if (input.sessionMode === 'new') {
    const started = await callBotRpc<{ sessionId: string }>(input.bot, 'bots.session.start', {
      botId: input.bot.id
    })
    sessionId = started.sessionId
    sessionTitle = input.fallbackTitle.trim() || '新建会话'
  } else {
    if (!input.existingChat) {
      throw new Error('请选择要发送到的已有会话')
    }
    sessionId = input.existingChat.liveSessionId ?? input.existingChat.chatId
    sessionTitle =
      input.existingChat.title.trim() ||
      (input.existingChat.origin === 'home' ? '主会话' : '已有会话')
  }
  await sendMatterToStructuredSession({ ...input, sessionId, target: botTarget(input.bot) })
  const modelDisplay = input.modelLabel || input.modelId
  const effortDisplay = input.effortLabel || input.effortValue
  return {
    id: createBrowserUuid(),
    targetKind: 'bot',
    hostId: input.bot.hostId,
    targetId: input.bot.id,
    targetName: input.bot.name,
    sessionId,
    sessionTitle,
    ...(modelDisplay ? { model: modelDisplay } : {}),
    ...(effortDisplay ? { reasoningEffort: effortDisplay } : {}),
    createdAt: Date.now()
  }
}

export async function dispatchMatterToGroup(input: {
  group: BotGroup
  sessionMode: 'new' | 'existing'
  threadId?: string
  existingThreadTitle?: string
  mentionBotName?: string
  text: string
  fallbackTitle: string
}): Promise<MatterLinkedSession> {
  let activeGroup = input.group
  let targetThreadId: string | undefined
  let sessionTitle: string
  if (input.sessionMode === 'new') {
    const created = await callBotGroupRpc<{ group: BotGroup; threadId: string }>(
      input.group,
      'bots.groups.newThread',
      { groupId: input.group.id }
    )
    activeGroup = created.group
    targetThreadId = created.threadId
    sessionTitle = input.fallbackTitle.trim() || '新建话题'
  } else {
    targetThreadId = input.threadId || undefined
    sessionTitle = targetThreadId
      ? input.existingThreadTitle?.trim() || botGroupRoomLabel(input.group, targetThreadId)
      : '主聊天'
  }
  await callBotRpc<{ message: BotGroupMessage }>(activeGroup, 'bots.groups.send', {
    groupId: activeGroup.id,
    ...(targetThreadId ? { threadId: targetThreadId } : {}),
    revision: activeGroup.revision,
    messageId: createBrowserUuid(),
    text: input.text
  })
  await refreshBotHostGroups(activeGroup.hostId).catch(() => undefined)
  return {
    id: createBrowserUuid(),
    targetKind: 'group',
    hostId: activeGroup.hostId,
    targetId: activeGroup.id,
    targetName: activeGroup.name,
    sessionId: targetThreadId ?? activeGroup.id,
    sessionTitle,
    ...(targetThreadId ? { threadId: targetThreadId } : {}),
    ...(input.mentionBotName ? { mentionBotName: input.mentionBotName } : {}),
    createdAt: Date.now()
  }
}

export async function openMatterLinkedSession(
  link: MatterLinkedSession,
  bots: readonly Bot[],
  groups: readonly BotGroup[]
): Promise<boolean> {
  if (link.targetKind === 'agent') {
    return openMatterAgentSession(link)
  }
  if (link.targetKind === 'bot') {
    const bot =
      bots.find((entry) => entry.id === link.targetId && entry.hostId === link.hostId) ??
      bots.find((entry) => entry.id === link.targetId)
    if (!bot) {
      toast.error(`未找到 Bot「${link.targetName}」，可能已被移除`)
      return false
    }
    useAppStore.getState().closeTaskPage()
    openBotSession(bot, link.sessionId)
    return true
  }
  const group =
    groups.find((entry) => entry.id === link.targetId && entry.hostId === link.hostId) ??
    groups.find((entry) => entry.id === link.targetId)
  if (!group) {
    toast.error(`未找到群聊「${link.targetName}」，可能已被移除`)
    return false
  }
  useAppStore.getState().closeTaskPage()
  const roomId = link.threadId ?? group.id
  const label = link.threadId
    ? botGroupRoomLabel(group, link.threadId) || link.sessionTitle
    : group.name
  await openBotGroupRoom(group, roomId, label)
  return true
}
