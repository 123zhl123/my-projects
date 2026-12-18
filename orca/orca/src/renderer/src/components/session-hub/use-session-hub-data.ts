import { useMemo, useSyncExternalStore } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store'
import { selectFrontTab } from '@/store/slices/tabs/active-tab-selection'
import { useTranslate } from '@/i18n/use-translate'
import { useBotHomeWorkspaces, useBots, useBotsEnabled } from '@/lib/bot-catalog'
import { readBotHostState, subscribeToBotChanges } from '@/lib/bot-catalog-snapshot'
import { useBotGroups } from '@/lib/bot-group-list'
import { selectActiveBotGroupRoomId } from '@/lib/bot-group-catalog'
import { botGroupRoomLabel } from '@/lib/bot-group-room-label'
import { botGroupRoomSessions } from '@/lib/bot-group-room-sessions'
import { botRefKey } from '@/lib/bot-hosts'
import { getHostKeyedBotSidebarEntries } from '@/components/bots/bot-sidebar-entry-keys'
import { useBotSidebarArrangement } from '@/components/bots/use-bot-sidebar-arrangement'
import { terminalTabHasUnreadActivity } from '@/components/tab-bar/terminal-tabs/terminal-tab-activity-status'
import type { Bot } from '../../../../shared/bot-types'
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'
import {
  botGroupRoom,
  isBotGroupMemberSession,
  type BotGroup
} from '../../../../shared/bots/bot-group'
import { botGroupStatus } from '../../../../shared/bots/bot-group-status'
import type { SessionHubCreateTarget, SessionHubExistingSession } from './session-hub-model'
import {
  buildSessionHubCreateTargets,
  buildSessionHubExistingSessions,
  type SessionHubGroupRoomSpec
} from './session-hub-data-builders'
import { useSessionHubBotTrees } from './use-session-hub-bot-trees'
import { useSessionHubBotItems } from './use-session-hub-bot-items'
import { useSessionHubAgentChats } from './use-session-hub-agent-chats'

const NO_BOTS = [] as const
const NO_GROUPS = [] as const

export type SessionHubData = {
  createTargets: readonly SessionHubCreateTarget[]
  existingSessions: readonly SessionHubExistingSession[]
  loadingWorkersForKey: string | null
  ensureAllWorkersLoaded: (bot: Bot, chat: BotChatTreeChat) => void
  refreshAgentCatalog: () => Promise<void>
}

export function useSessionHubData(open: boolean): SessionHubData {
  const t = useTranslate()
  const botsEnabled = useBotsEnabled()
  const allBots = useBots()
  const allGroups = useBotGroups()
  const bots = useMemo(() => (botsEnabled ? allBots : NO_BOTS), [botsEnabled, allBots])
  const groups = useMemo(() => (botsEnabled ? allGroups : NO_GROUPS), [botsEnabled, allGroups])
  const botHomes = useBotHomeWorkspaces(bots, NO_GROUPS)
  const groupHomes = useBotHomeWorkspaces(NO_BOTS, groups)

  const savedBotEntries = useMemo(
    () => getHostKeyedBotSidebarEntries(bots, NO_GROUPS, botHomes),
    [bots, botHomes]
  )
  const arrangedBotEntries = useBotSidebarArrangement(savedBotEntries)
  const botOrderKey = arrangedBotEntries
    .flatMap((entry) => (entry.kind === 'bot' ? [botRefKey(entry.bot)] : []))
    .join('\n')
  const orderedBots = useMemo<readonly Bot[]>(() => {
    if (!botOrderKey) {
      return NO_BOTS
    }
    const byKey = new Map(bots.map((bot) => [botRefKey(bot), bot]))
    return botOrderKey.split('\n').flatMap((key) => {
      const bot = byKey.get(key)
      return bot ? [bot] : []
    })
  }, [bots, botOrderKey])

  const savedGroupEntries = useMemo(
    () => getHostKeyedBotSidebarEntries(NO_BOTS, groups, groupHomes),
    [groups, groupHomes]
  )
  const arrangedGroupEntries = useBotSidebarArrangement(savedGroupEntries)
  const groupOrderKey = arrangedGroupEntries
    .flatMap((entry) =>
      entry.kind === 'group' ? [`${entry.group.hostId}\u0000${entry.group.id}`] : []
    )
    .join('\n')
  const orderedGroups = useMemo<readonly BotGroup[]>(() => {
    if (!groupOrderKey) {
      return NO_GROUPS
    }
    const byKey = new Map(groups.map((group) => [`${group.hostId}\u0000${group.id}`, group]))
    return groupOrderKey.split('\n').flatMap((key) => {
      const group = byKey.get(key)
      return group ? [group] : []
    })
  }, [groups, groupOrderKey])

  const botHostStatesKey = useSyncExternalStore(
    subscribeToBotChanges,
    () =>
      orderedBots
        .map(
          (bot) => `${botRefKey(bot)}\u0001${readBotHostState(bot.hostId) === 'offline' ? 1 : 0}`
        )
        .join('\n'),
    () => ''
  )
  const botMetaByKey = useMemo(() => {
    const map = new Map<string, { offline: boolean }>()
    if (!botHostStatesKey) {
      return map
    }
    for (const line of botHostStatesKey.split('\n')) {
      const separator = line.lastIndexOf('\u0001')
      if (separator > 0) {
        map.set(line.slice(0, separator), { offline: line.slice(separator + 1) === '1' })
      }
    }
    return map
  }, [botHostStatesKey])

  const { rawTreesByBotKey, extraFinishedByChatKey, loadingWorkersForKey, ensureAllWorkersLoaded } =
    useSessionHubBotTrees(open, orderedBots)
  const itemsReadByBotKey = useSessionHubBotItems(open, orderedBots)
  const { agentChats, agentStatusBySessionId, agentAcks, agentAvailability, refreshAgentCatalog } =
    useSessionHubAgentChats(open)

  const groupMemberChatBySessionId = useMemo(() => {
    const bySession = new Map<string, BotChatTreeChat>()
    for (const tree of rawTreesByBotKey.values()) {
      for (const chat of tree.chats) {
        if (isBotGroupMemberSession(chat.chatId)) {
          bySession.set(chat.chatId, chat)
        }
      }
    }
    return bySession
  }, [rawTreesByBotKey])

  const botTurnPaneKeys = useMemo(() => {
    const keys: string[] = []
    for (const tree of rawTreesByBotKey.values()) {
      for (const chat of tree.chats) {
        if (chat.turnDone) {
          keys.push(chat.turnDone.paneKey)
        }
      }
    }
    return keys
  }, [rawTreesByBotKey])

  const botTurnAcks = useAppStore(
    useShallow((state) => botTurnPaneKeys.map((key) => state.acknowledgedAgentsByPaneKey[key] ?? 0))
  )

  const groupRoomSpecs = useMemo<SessionHubGroupRoomSpec[]>(
    () =>
      orderedGroups.flatMap((group) => [
        {
          group,
          roomId: group.id,
          roomLabel: t('bots.chats.home', 'Home Chat'),
          members: botGroupRoom(group, undefined).members,
          formerSessionIds: group.formerSessionIds ?? [],
          lastActiveAt: group.latest?.at ?? group.createdAt
        },
        ...(group.threads ?? []).map((thread) => ({
          group,
          roomId: thread.id,
          roomLabel: botGroupRoomLabel(group, thread.id),
          members: botGroupRoom(group, thread.id).members,
          formerSessionIds: thread.formerSessionIds ?? [],
          lastActiveAt: thread.createdAt
        }))
      ]),
    [orderedGroups, t]
  )

  const groupRoomStatuses = useAppStore(
    useShallow((state) => {
      const now = Date.now()
      return groupRoomSpecs.map((spec) =>
        botGroupStatus({ members: spec.members }, state.agentStatusByPaneKey, now)
      )
    })
  )

  const groupRoomUnreads = useAppStore(
    useShallow((state) =>
      groupRoomSpecs.map((spec) =>
        botGroupRoomSessions(spec.roomId).some((session) =>
          terminalTabHasUnreadActivity({
            terminalTabId: session.id,
            unreadTerminalTabs: state.unreadTerminalTabs,
            unreadAgentCompletionPanes: state.unreadAgentCompletionPanes
          })
        )
      )
    )
  )

  const activeContext = useAppStore(
    useShallow((state) => {
      const frontTab = selectFrontTab(state)
      return {
        activeView: state.activeView,
        activeWorkspaceId: state.activeWorkspaceKey ?? state.activeWorktreeId,
        frontTabContentType: frontTab?.contentType ?? null,
        frontTabEntityId: frontTab?.entityId ?? null,
        activeBotGroupRoomId: selectActiveBotGroupRoomId(state)
      }
    })
  )

  const createTargets = useMemo(
    () =>
      buildSessionHubCreateTargets({
        orderedBots,
        orderedGroups,
        botMetaByKey,
        agentAvailabilityByAgent:
          agentAvailability?.state === 'received' ? agentAvailability.byAgent : undefined,
        t
      }),
    [orderedBots, orderedGroups, botMetaByKey, agentAvailability, t]
  )

  const existingSessions = useMemo(() => {
    const botAckByPane = new Map(
      botTurnPaneKeys.map((key, index) => [key, botTurnAcks[index] ?? 0])
    )
    return buildSessionHubExistingSessions({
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
    })
  }, [
    orderedBots,
    rawTreesByBotKey,
    itemsReadByBotKey,
    botTurnPaneKeys,
    botTurnAcks,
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
  ])

  return {
    createTargets,
    existingSessions,
    loadingWorkersForKey,
    ensureAllWorkersLoaded,
    refreshAgentCatalog
  }
}
