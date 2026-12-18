import { botRefKey } from '@/lib/bot-hosts'
import { agentChatActivity } from '@/components/agents/agent-chat-activity'
import type { BotItemsRead } from '@/components/bots/items/use-bot-items'
import type { Translate } from '@/i18n/use-translate'
import type { Bot } from '../../../../shared/bot-types'
import {
  chatRunningCount,
  chatWaitingCount,
  type BotChatTreeChat,
  type BotChatTreeRead,
  type BotChatTreeWorker
} from '../../../../shared/bots/bot-chat-tree'
import {
  isBotGroupMemberSession,
  type BotGroup,
  type BotGroupMember
} from '../../../../shared/bots/bot-group'
import {
  LIGHTWEIGHT_AGENTS,
  LIGHTWEIGHT_AGENT_NAMES,
  type LightweightAgentChat
} from '../../../../shared/agent-session/lightweight-agents'
import type { AgentSessionAgentAvailability } from '../../../../shared/agent-session/agent-discovery/agent-session-agent-availability'
import type { AgentSessionStatusSummary } from '../../../../shared/agent-session/agent-session-wire'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import {
  collectBotChatWorkers,
  orderSessionHubCreateTargets,
  sortSessionHubExistingSessions,
  type SessionHubCreateTarget,
  type SessionHubExistingSession
} from './session-hub-model'
import {
  classifyAgentChatStatusTier,
  classifyBotChatStatusTier,
  classifyBotGroupRoomStatusTier,
  collectSessionHubNeedsYouAttribution,
  groupRoomNeedsYouSummary,
  privateChatNeedsYouCount
} from './session-hub-status'
import { sessionHubBotChatKey } from './use-session-hub-bot-trees'

export type SessionHubBotMeta = {
  offline: boolean
}

export type SessionHubGroupRoomSpec = {
  group: BotGroup
  roomId: string
  roomLabel: string
  members: BotGroupMember[]
  formerSessionIds: readonly string[]
  lastActiveAt: number
}

export type SessionHubActiveContext = {
  activeView: string
  activeWorkspaceId: string | null
  frontTabContentType: string | null
  frontTabEntityId: string | null
  activeBotGroupRoomId: string | null
}

export function buildSessionHubCreateTargets(input: {
  orderedBots: readonly Bot[]
  orderedGroups: readonly BotGroup[]
  botMetaByKey: ReadonlyMap<string, SessionHubBotMeta>
  agentAvailabilityByAgent: ReadonlyMap<string, AgentSessionAgentAvailability> | undefined
  t: Translate
}): SessionHubCreateTarget[] {
  const { orderedBots, orderedGroups, botMetaByKey, agentAvailabilityByAgent, t } = input
  const botTargets: SessionHubCreateTarget[] = orderedBots.map((bot) => {
    const offline = botMetaByKey.get(botRefKey(bot))?.offline ?? false
    return {
      id: `create:bot:${bot.hostId}:${bot.id}`,
      kind: 'bot',
      bot,
      label: bot.name,
      subtitle: offline ? t('sessionHub.botOffline', 'Offline') : bot.agent || null,
      disabled: offline,
      offline
    }
  })
  const agentTargets: SessionHubCreateTarget[] = LIGHTWEIGHT_AGENTS.map((agent) => {
    const info = agentAvailabilityByAgent?.get(agent)
    const unavailable =
      info?.state === 'refused' ||
      info?.chatProgram === 'missing' ||
      info?.chatProgram === 'installable'
    const checking = !info || info.state === 'unknown'
    return {
      id: `create:agent:${agent}`,
      kind: 'agent',
      agent,
      label: LIGHTWEIGHT_AGENT_NAMES[agent],
      subtitle: unavailable
        ? t('sessionHub.agentUnavailable', 'CLI unavailable')
        : checking
          ? t('sessionHub.agentChecking', 'Checking…')
          : null,
      disabled: unavailable || checking,
      unavailable,
      checking
    }
  })
  const groupTargets: SessionHubCreateTarget[] = orderedGroups.map((group) => ({
    id: `create:group:${group.hostId}:${group.id}`,
    kind: 'group',
    group,
    label: group.name,
    subtitle: t('sessionHub.groupMembersCount', '{{count}} members', {
      count: group.members.length + (group.remoteMembers?.length ?? 0)
    }),
    disabled: false
  }))
  return orderSessionHubCreateTargets([...botTargets, ...agentTargets, ...groupTargets])
}

export function buildSessionHubExistingSessions(input: {
  orderedBots: readonly Bot[]
  rawTreesByBotKey: ReadonlyMap<string, BotChatTreeRead>
  itemsReadByBotKey: ReadonlyMap<string, BotItemsRead>
  botAckByPane: ReadonlyMap<string, number>
  extraFinishedByChatKey: Readonly<Record<string, BotChatTreeWorker[]>>
  agentChats: readonly LightweightAgentChat[]
  agentStatusBySessionId: ReadonlyMap<string, AgentSessionStatusSummary>
  agentAcks: readonly number[]
  groupRoomSpecs: readonly SessionHubGroupRoomSpec[]
  groupRoomStatuses: readonly ('permission' | 'working' | null)[]
  groupRoomUnreads: readonly boolean[]
  groupMemberChatBySessionId: ReadonlyMap<string, BotChatTreeChat>
  activeContext: SessionHubActiveContext
  now?: number
  t: Translate
}): SessionHubExistingSession[] {
  const {
    orderedBots,
    rawTreesByBotKey,
    itemsReadByBotKey,
    botAckByPane,
    extraFinishedByChatKey,
    agentChats,
    agentStatusBySessionId,
    agentAcks,
    groupRoomSpecs,
    groupRoomStatuses,
    groupRoomUnreads,
    groupMemberChatBySessionId,
    activeContext,
    t
  } = input
  const now = input.now ?? Date.now()
  const sessions: SessionHubExistingSession[] = []

  const { attributedByBotKey, groupNeedsYouBySessionId } = collectSessionHubNeedsYouAttribution(
    orderedBots,
    itemsReadByBotKey,
    now
  )

  for (const bot of orderedBots) {
    const botKey = botRefKey(bot)
    const rawTree = rawTreesByBotKey.get(botKey)
    if (!rawTree) {
      continue
    }
    const attributed = attributedByBotKey.get(botKey)
    const botWorkspaceId = folderWorkspaceKey(bot.folderWorkspaceId)
    // Read private Bot chats directly from rawTree so group-room workers never bleed into private Home Chat.
    const chats = rawTree.chats.filter((chat) => !isBotGroupMemberSession(chat.chatId))

    for (const chat of chats) {
      const unread = chat.turnDone
        ? (botAckByPane.get(chat.turnDone.paneKey) ?? 0) < chat.turnDone.at
        : chat.unread
      const resolvedChat: BotChatTreeChat = { ...chat, unread }
      const title =
        chat.origin === 'home' && !chat.closed
          ? t('bots.chats.home', 'Home Chat')
          : chat.title || t('bots.chats.untitled', 'New chat')
      const extraFinished = extraFinishedByChatKey[sessionHubBotChatKey(bot, chat.chatId)] ?? []
      const workers = collectBotChatWorkers(bot, resolvedChat, title, extraFinished)
      const chatNeedsYouItems = privateChatNeedsYouCount(
        resolvedChat,
        attributed,
        bot.chatSessionId
      )
      sessions.push({
        id: `session:bot:${bot.hostId}:${bot.id}:${chat.chatId}`,
        kind: 'bot',
        bot,
        chat: resolvedChat,
        title,
        ownerName: bot.name,
        statusTier: classifyBotChatStatusTier(resolvedChat, chatNeedsYouItems),
        unread,
        lastActiveAt: resolvedChat.lastActiveAt,
        current:
          activeContext.activeWorkspaceId === botWorkspaceId &&
          activeContext.frontTabContentType === 'agent-session' &&
          (activeContext.frontTabEntityId === chat.chatId ||
            (Boolean(chat.liveSessionId) && activeContext.frontTabEntityId === chat.liveSessionId)),
        workers,
        workerTotal: Math.max(
          workers.length,
          resolvedChat.runningTotal + resolvedChat.finishedTotal
        ),
        waitingWorkerCount: chatWaitingCount(resolvedChat),
        runningWorkerCount: chatRunningCount(resolvedChat),
        preview: resolvedChat.preview ?? null
      })
    }
  }

  agentChats.forEach((chat, index) => {
    const activity = agentChatActivity(
      agentStatusBySessionId.get(chat.sessionId),
      agentAcks[index] ?? 0
    )
    sessions.push({
      id: `session:agent:${chat.agent}:${chat.sessionId}`,
      kind: 'agent',
      chat,
      title: chat.title,
      ownerName: LIGHTWEIGHT_AGENT_NAMES[chat.agent],
      statusTier: classifyAgentChatStatusTier(activity),
      unread: activity.unread,
      lastActiveAt: chat.lastActiveAt,
      current:
        activeContext.activeView === 'terminal' && activeContext.frontTabEntityId === chat.sessionId
    })
  })

  groupRoomSpecs.forEach((spec, index) => {
    const groupStatus = groupRoomStatuses[index] ?? null
    const unread = groupRoomUnreads[index] ?? false
    const roomSessionIds = new Set([
      ...spec.members.map((member) => member.sessionId),
      ...spec.formerSessionIds
    ])
    const memberLiveStates: BotChatTreeChat['live'][] = []
    const memberRunningWorkers: BotChatTreeWorker[] = []
    for (const member of spec.members) {
      const memberChat = groupMemberChatBySessionId.get(member.sessionId)
      if (memberChat) {
        memberLiveStates.push(memberChat.live)
        memberRunningWorkers.push(...memberChat.running)
      }
    }
    const { count: groupNeedsYouItems, latestAt: latestGroupNeedsYouAt } = groupRoomNeedsYouSummary(
      roomSessionIds,
      groupNeedsYouBySessionId
    )
    sessions.push({
      id: `session:group:${spec.group.hostId}:${spec.group.id}:${spec.roomId}`,
      kind: 'group',
      group: spec.group,
      roomId: spec.roomId,
      roomLabel: spec.roomLabel,
      title: spec.roomId === spec.group.id ? spec.group.name : spec.roomLabel,
      ownerName: spec.group.name,
      statusTier: classifyBotGroupRoomStatusTier({
        groupStatus,
        unread,
        memberLiveStates,
        memberRunningWorkers,
        groupNeedsYouItems
      }),
      groupStatus,
      unread,
      lastActiveAt: Math.max(spec.lastActiveAt, latestGroupNeedsYouAt),
      current: activeContext.activeBotGroupRoomId === spec.roomId
    })
  })

  return sortSessionHubExistingSessions(sessions)
}
