import { describe, expect, it } from 'vitest'
import { botRefKey } from '@/lib/bot-hosts'
import type { Bot } from '../../../../shared/bot-types'
import type {
  BotChatTreeChat,
  BotChatTreeRead,
  BotChatTreeWorker
} from '../../../../shared/bots/bot-chat-tree'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import type { BotItem } from '../../../../shared/bots/bot-items'
import { resolveWindowShortcutAction } from '../../../../shared/keybindings/window-shortcut-policy'
import { ModifierDoubleTapDetector } from '../../../../shared/keybindings/modifier-double-tap-detector'
import { buildSessionHubExistingSessions } from './session-hub-data-builders'
import {
  attributeBotNeedsYouItemsByChat,
  classifyAgentChatStatusTier,
  classifyBotChatStatusTier,
  classifyBotGroupRoomStatusTier,
  classifyWorkerStatusTier,
  collectBotChatWorkers,
  orderSessionHubCreateTargets,
  resolveBotWorkerHostChatId,
  sortSessionHubExistingSessions,
  type SessionHubExistingSession
} from './session-hub-model'
import {
  INITIAL_SESSION_HUB_NAV_STATE,
  hoverSessionHubItem,
  moveSessionHubHorizontal,
  resolveHorizontalColumnMove,
  resolveSessionHubNavState,
  stepSessionHubVertical
} from './session-hub-navigation-math'

const TEST_BOT = {
  id: 'bot-1',
  hostId: 'local',
  name: 'Alpha Bot',
  folderWorkspaceId: 'ws-bot-1',
  chatSessionId: 'home-session-live'
} as unknown as Bot

const IDENTITY_T = ((_: string, fallback?: string) => fallback ?? '') as unknown as Parameters<
  typeof buildSessionHubExistingSessions
>[0]['t']

function makeBotItem(
  overrides: Partial<BotItem> & { number: number; chat: BotItem['chat'] }
): BotItem {
  return {
    uid: `item-${overrides.number}`,
    owner: { botId: TEST_BOT.id, name: TEST_BOT.name },
    title: `Item #${overrides.number}`,
    description: null,
    doneMeans: null,
    status: 'needs_you',
    madeBy: null,
    question: null,
    closeNote: null,
    wait: null,
    links: [],
    version: 1,
    lastEventId: '1',
    othersLastEventId: '1',
    snoozedUntil: null,
    lastActivityAt: 2000,
    createdAt: 1000,
    updatedAt: 2000,
    closedAt: null,
    ...overrides
  }
}

function makeWorker(overrides: Partial<BotChatTreeWorker> & { key: string }): BotChatTreeWorker {
  return {
    title: overrides.key,
    state: 'running',
    startedAt: 1000,
    ...overrides
  }
}

function makeBotChat(overrides: Partial<BotChatTreeChat> = {}): BotChatTreeChat {
  return {
    chatId: 'chat-1',
    title: 'Bot Chat',
    origin: 'side',
    live: 'idle',
    lastActiveAt: 1000,
    unread: false,
    closed: false,
    running: [],
    runningTotal: 0,
    finished: [],
    finishedTotal: 0,
    failedTotal: 0,
    ...overrides
  }
}

describe('session-hub-model', () => {
  it('orders create targets strictly as Bot -> Agent -> Group', () => {
    const ordered = orderSessionHubCreateTargets([
      { id: 'g1', kind: 'group' as const },
      { id: 'a1', kind: 'agent' as const },
      { id: 'b1', kind: 'bot' as const },
      { id: 'g2', kind: 'group' as const },
      { id: 'b2', kind: 'bot' as const },
      { id: 'a2', kind: 'agent' as const }
    ])
    expect(ordered.map((item) => item.id)).toEqual(['b1', 'b2', 'a1', 'a2', 'g1', 'g2'])
  })

  it('classifies Bot, Agent, Group, and Worker statuses into the 4 required tiers', () => {
    expect(classifyBotChatStatusTier(makeBotChat({ live: 'needs-you' }))).toBe('needs_decision')
    expect(
      classifyBotChatStatusTier(
        makeBotChat({
          live: 'replying',
          running: [makeWorker({ key: 'w1', state: 'needs-you' })],
          runningTotal: 1
        })
      )
    ).toBe('needs_decision')
    expect(classifyBotChatStatusTier(makeBotChat({ origin: 'home', closed: false }), 2)).toBe(
      'needs_decision'
    )
    expect(classifyBotChatStatusTier(makeBotChat({ live: 'idle', unread: true }))).toBe('done')
    expect(classifyBotChatStatusTier(makeBotChat({ live: 'replying', unread: true }))).toBe(
      'running'
    )
    expect(
      classifyBotChatStatusTier(
        makeBotChat({
          live: 'idle',
          running: [makeWorker({ key: 'w2', state: 'running' })],
          runningTotal: 1
        })
      )
    ).toBe('running')
    expect(classifyBotChatStatusTier(makeBotChat())).toBe('other')

    expect(classifyAgentChatStatusTier({ status: 'attention', unread: false })).toBe(
      'needs_decision'
    )
    expect(classifyAgentChatStatusTier({ status: 'done', unread: true })).toBe('done')
    expect(classifyAgentChatStatusTier({ status: 'working', unread: false })).toBe('running')
    expect(classifyAgentChatStatusTier({ status: null, unread: false })).toBe('other')

    expect(classifyBotGroupRoomStatusTier({ groupStatus: 'permission', unread: false })).toBe(
      'needs_decision'
    )
    expect(
      classifyBotGroupRoomStatusTier({
        groupStatus: null,
        unread: false,
        memberLiveStates: ['needs-you']
      })
    ).toBe('needs_decision')
    expect(classifyBotGroupRoomStatusTier({ groupStatus: null, unread: true })).toBe('done')
    expect(classifyBotGroupRoomStatusTier({ groupStatus: 'working', unread: true })).toBe('running')
    expect(classifyBotGroupRoomStatusTier({ groupStatus: null, unread: false })).toBe('other')

    expect(classifyWorkerStatusTier({ state: 'needs-you' })).toBe('needs_decision')
    expect(classifyWorkerStatusTier({ state: 'done' })).toBe('done')
    expect(classifyWorkerStatusTier({ state: 'running' })).toBe('running')
    expect(classifyWorkerStatusTier({ state: 'asking-bot' })).toBe('running')
    expect(classifyWorkerStatusTier({ state: 'failed' })).toBe('other')
    expect(classifyWorkerStatusTier({ state: 'unreachable' })).toBe('other')
  })

  it('sorts Column 2 flat by status tier then Bot -> Agent -> Group then recency', () => {
    const items: Pick<
      SessionHubExistingSession,
      'id' | 'kind' | 'title' | 'statusTier' | 'lastActiveAt'
    >[] = [
      { id: 'other-bot', kind: 'bot', title: 'Other Bot', statusTier: 'other', lastActiveAt: 900 },
      {
        id: 'running-group',
        kind: 'group',
        title: 'Running Group',
        statusTier: 'running',
        lastActiveAt: 800
      },
      {
        id: 'running-bot',
        kind: 'bot',
        title: 'Running Bot',
        statusTier: 'running',
        lastActiveAt: 100
      },
      {
        id: 'done-agent',
        kind: 'agent',
        title: 'Done Agent',
        statusTier: 'done',
        lastActiveAt: 500
      },
      {
        id: 'done-bot-old',
        kind: 'bot',
        title: 'Done Bot Old',
        statusTier: 'done',
        lastActiveAt: 100
      },
      {
        id: 'done-bot-new',
        kind: 'bot',
        title: 'Done Bot New',
        statusTier: 'done',
        lastActiveAt: 600
      },
      {
        id: 'decide-group',
        kind: 'group',
        title: 'Decide Group',
        statusTier: 'needs_decision',
        lastActiveAt: 999
      },
      {
        id: 'decide-agent',
        kind: 'agent',
        title: 'Decide Agent',
        statusTier: 'needs_decision',
        lastActiveAt: 200
      },
      {
        id: 'decide-bot',
        kind: 'bot',
        title: 'Decide Bot',
        statusTier: 'needs_decision',
        lastActiveAt: 50
      }
    ]
    expect(sortSessionHubExistingSessions(items).map((item) => item.id)).toEqual([
      'decide-bot',
      'decide-agent',
      'decide-group',
      'done-bot-new',
      'done-bot-old',
      'done-agent',
      'running-bot',
      'running-group',
      'other-bot'
    ])
  })

  it('collects and sorts workers as needs_decision -> running -> done -> other (with newest first within each tier)', () => {
    const chat = makeBotChat({
      running: [
        makeWorker({ key: 'w-run-old', state: 'running', startedAt: 250 }),
        makeWorker({ key: 'w-asking', state: 'asking-bot', startedAt: 400 }),
        makeWorker({ key: 'w-wait-old', state: 'needs-you', startedAt: 100 }),
        makeWorker({ key: 'w-wait-new', state: 'needs-you', startedAt: 350 }),
        makeWorker({ key: 'w-unreachable', state: 'unreachable', startedAt: 550 })
      ],
      runningTotal: 5,
      finished: [
        makeWorker({ key: 'w-fail', state: 'failed', startedAt: 200, settledAt: 500 }),
        makeWorker({ key: 'w-done-new', state: 'done', startedAt: 300, settledAt: 900 })
      ],
      finishedTotal: 3
    })
    const extraHistorical = [
      makeWorker({ key: 'w-done-old', state: 'done', startedAt: 50, settledAt: 150 }),
      // Overlap with running should keep the running record.
      makeWorker({ key: 'w-run-old', state: 'done', startedAt: 250, settledAt: 800 })
    ]
    const workers = collectBotChatWorkers(TEST_BOT, chat, 'Bot Chat', extraHistorical)
    expect(workers.map((item) => `${item.worker.key}:${item.statusTier}`)).toEqual([
      'w-wait-new:needs_decision',
      'w-wait-old:needs_decision',
      'w-asking:running',
      'w-run-old:running',
      'w-done-new:done',
      'w-done-old:done',
      'w-unreachable:other',
      'w-fail:other'
    ])
  })

  it('navigates workers, sessions, create in visual order and skips an empty workers column', () => {
    expect(
      resolveHorizontalColumnMove('sessions', 'left', { create: 3, sessions: 4, workers: 0 })
    ).toBe('sessions')
    expect(
      resolveHorizontalColumnMove('sessions', 'left', { create: 3, sessions: 4, workers: 0 }, true)
    ).toBe('create')
    expect(
      resolveHorizontalColumnMove('sessions', 'left', { create: 3, sessions: 4, workers: 2 })
    ).toBe('workers')
    expect(
      resolveHorizontalColumnMove('workers', 'right', { create: 3, sessions: 4, workers: 2 })
    ).toBe('sessions')

    expect(resolveWindowShortcutAction({ key: 'i', code: 'KeyI', meta: true }, 'darwin')).toEqual({
      type: 'toggleSessionHub'
    })
    expect(resolveWindowShortcutAction({ key: 'i', code: 'KeyI', control: true }, 'linux')).toEqual(
      { type: 'toggleSessionHub' }
    )
  })

  it('resolves DoubleTap+Mod on the second press without waiting for release or a timer', () => {
    for (const platform of ['darwin', 'linux', 'win32'] as const) {
      const detector = new ModifierDoubleTapDetector()
      const modifier = platform === 'darwin' ? 'Cmd' : 'Ctrl'
      const event = { modifier, isModifierOnly: true, isAutoRepeat: false } as const
      expect(detector.process({ ...event, type: 'keyDown' }, 0)).toBeNull()
      expect(detector.process({ ...event, type: 'keyUp' }, 25)).toBeNull()
      const detected = detector.process({ ...event, type: 'keyDown' }, 60)
      expect(detected).toEqual({ modifier })
      expect(
        resolveWindowShortcutAction(
          { type: 'keyDown', doubleTapModifier: detected!.modifier },
          platform,
          { 'sessionHub.toggle': ['DoubleTap+Mod'] }
        )
      ).toEqual({ type: 'toggleSessionHub' })
      expect(detector.process({ ...event, type: 'keyUp' }, 75)).toBeNull()
    }
  })

  it('attributes group-room needs_you items and group workers strictly to the owning group room without leaking into private Bot Home Chat', () => {
    const now = 10_000
    const groupMemberSessionId = 'bot-group-member-6452407a-ff16-41bc-acae-733c772420c8'
    const sideChatId = 'side-chat-1'
    const homeChat = makeBotChat({
      chatId: 'home-session-root',
      liveSessionId: 'home-session-live',
      origin: 'home',
      title: 'Home Chat',
      lastActiveAt: 1000
    })
    const sideChat = makeBotChat({
      chatId: sideChatId,
      origin: 'side',
      title: 'Side Chat',
      lastActiveAt: 900
    })
    const groupMemberChat = makeBotChat({
      chatId: groupMemberSessionId,
      origin: 'side',
      title: 'Group member session',
      live: 'idle',
      running: [makeWorker({ key: 'w-group', state: 'running', startedAt: 4000 })],
      runningTotal: 1,
      lastActiveAt: 4000
    })
    const rawTree: BotChatTreeRead = {
      chats: [homeChat, sideChat, groupMemberChat],
      workspaceChats: {}
    }
    const groupNeedsYouItem = makeBotItem({
      number: 17,
      status: 'needs_you',
      lastActivityAt: 9000,
      chat: { id: groupMemberSessionId, kind: 'chat', title: 'Group member' }
    })
    const sideNeedsYouItem = makeBotItem({
      number: 18,
      status: 'needs_you',
      lastActivityAt: 8000,
      chat: { id: sideChatId, kind: 'chat', title: 'Side Chat' }
    })
    const snoozedHomeItem = makeBotItem({
      number: 19,
      status: 'needs_you',
      snoozedUntil: now + 60_000,
      chat: { id: 'home-session-root', kind: 'home', title: 'Home Chat' }
    })

    const attributed = attributeBotNeedsYouItemsByChat(
      TEST_BOT,
      [groupNeedsYouItem, sideNeedsYouItem, snoozedHomeItem],
      now
    )
    expect(attributed.groupBySessionId.get(groupMemberSessionId)?.count).toBe(1)
    expect(attributed.privateByChatId.get(sideChatId)?.count).toBe(1)
    expect(attributed.homeFallback.count).toBe(0)

    const group = {
      id: 'group-1',
      hostId: 'local',
      name: '激烈讨论群',
      members: [{ botId: TEST_BOT.id, sessionId: groupMemberSessionId }]
    } as unknown as BotGroup

    const sessions = buildSessionHubExistingSessions({
      orderedBots: [TEST_BOT],
      rawTreesByBotKey: new Map([[botRefKey(TEST_BOT), rawTree]]),
      itemsReadByBotKey: new Map([
        [
          botRefKey(TEST_BOT),
          {
            items: [groupNeedsYouItem, sideNeedsYouItem, snoozedHomeItem],
            counts: { needs_you: 2 },
            seenEventId: '0'
          }
        ]
      ]),
      botAckByPane: new Map(),
      extraFinishedByChatKey: {},
      agentChats: [],
      agentStatusBySessionId: new Map(),
      agentAcks: [],
      groupRoomSpecs: [
        {
          group,
          roomId: group.id,
          roomLabel: group.name,
          members: [{ botId: TEST_BOT.id, sessionId: groupMemberSessionId }],
          formerSessionIds: [],
          lastActiveAt: 2000
        }
      ],
      groupRoomStatuses: [null],
      groupRoomUnreads: [false],
      groupMemberChatBySessionId: new Map([[groupMemberSessionId, groupMemberChat]]),
      activeContext: {
        activeView: 'terminal',
        activeWorkspaceId: null,
        frontTabContentType: null,
        frontTabEntityId: null,
        activeBotGroupRoomId: null
      },
      now,
      t: IDENTITY_T
    })

    const homeRow = sessions.find((s) => s.kind === 'bot' && s.chat.chatId === 'home-session-root')
    const sideRow = sessions.find((s) => s.kind === 'bot' && s.chat.chatId === sideChatId)
    const groupRow = sessions.find((s) => s.kind === 'group' && s.roomId === group.id)

    expect(homeRow?.statusTier).toBe('other')
    expect(homeRow?.kind === 'bot' ? homeRow.workers : []).toHaveLength(0)
    expect(sideRow?.statusTier).toBe('needs_decision')
    expect(groupRow?.statusTier).toBe('needs_decision')
    expect(groupRow?.lastActiveAt).toBe(9000)
    // Group member sessions must never appear as standalone private Bot rows.
    expect(sessions.some((s) => s.kind === 'bot' && s.chat.chatId === groupMemberSessionId)).toBe(
      false
    )
  })

  it('resolves hostChatId accurately for live, cleared Home, side, and closed Bot chats', () => {
    expect(
      resolveBotWorkerHostChatId(
        TEST_BOT,
        makeBotChat({ chatId: 'home-root', liveSessionId: 'home-live', origin: 'home' })
      )
    ).toBe('home-live')
    expect(
      resolveBotWorkerHostChatId(
        TEST_BOT,
        makeBotChat({ chatId: 'side-root', liveSessionId: 'side-live', origin: 'side' })
      )
    ).toBe('side-live')
    expect(
      resolveBotWorkerHostChatId(
        TEST_BOT,
        makeBotChat({ chatId: 'closed-side', origin: 'side', closed: true })
      )
    ).toBe('home-session-live')

    const workers = collectBotChatWorkers(
      TEST_BOT,
      makeBotChat({
        chatId: 'home-root',
        liveSessionId: 'home-live',
        origin: 'home',
        finished: [makeWorker({ key: 'w-1', dispatchId: 'ctx-1', state: 'done', settledAt: 500 })],
        finishedTotal: 1
      }),
      'Home Chat'
    )
    expect(workers[0]?.hostChatId).toBe('home-live')
  })

  it('applies atomic vertical/horizontal navigation and avoids redundant state updates on same-row hover', () => {
    const botChat = makeBotChat({
      chatId: 'bot-chat-1',
      running: [makeWorker({ key: 'w-1', state: 'running', startedAt: 100 })],
      runningTotal: 1
    })
    const sessions: SessionHubExistingSession[] = [
      {
        id: 'session:bot:local:bot-1:bot-chat-1',
        kind: 'bot',
        bot: TEST_BOT,
        chat: botChat,
        title: 'Home Chat',
        ownerName: TEST_BOT.name,
        statusTier: 'running',
        unread: false,
        lastActiveAt: 100,
        current: false,
        workers: collectBotChatWorkers(TEST_BOT, botChat, 'Home Chat'),
        workerTotal: 1,
        waitingWorkerCount: 0,
        runningWorkerCount: 1,
        preview: null
      },
      {
        id: 'session:bot:local:bot-1:bot-chat-2',
        kind: 'bot',
        bot: TEST_BOT,
        chat: makeBotChat({ chatId: 'bot-chat-2' }),
        title: 'Second Chat',
        ownerName: TEST_BOT.name,
        statusTier: 'other',
        unread: false,
        lastActiveAt: 50,
        current: false,
        workers: [],
        workerTotal: 0,
        waitingWorkerCount: 0,
        runningWorkerCount: 0,
        preview: null
      }
    ]

    let state = resolveSessionHubNavState(INITIAL_SESSION_HUB_NAV_STATE, sessions)
    expect(state.activeColumn).toBe('sessions')
    expect(state.sessionsIndex).toBe(0)
    expect(state.inspectedSessionId).toBe(sessions[0]!.id)
    expect(resolveSessionHubNavState(INITIAL_SESSION_HUB_NAV_STATE, []).activeColumn).toBe('create')

    state = moveSessionHubHorizontal(state, 'right', false, 5, sessions)
    expect(state.activeColumn).toBe('create')
    const wrapped = moveSessionHubHorizontal(state, 'right', true, 5, sessions)
    expect(wrapped.activeColumn).toBe('workers')
    expect(moveSessionHubHorizontal(wrapped, 'left', true, 5, sessions).activeColumn).toBe('create')

    state = stepSessionHubVertical(state, 1, 5, sessions)
    state = stepSessionHubVertical(state, 1, 5, sessions)
    expect(state.createIndex).toBe(2)

    state = moveSessionHubHorizontal(state, 'left', false, 5, sessions)
    expect(state.activeColumn).toBe('sessions')
    expect(state.inspectedSessionId).toBe(sessions[0]!.id)

    state = moveSessionHubHorizontal(state, 'left', false, 5, sessions)
    expect(state.activeColumn).toBe('workers')

    state = moveSessionHubHorizontal(state, 'right', false, 5, sessions)
    state = stepSessionHubVertical(state, 1, 5, sessions)
    expect(state.sessionsIndex).toBe(1)
    expect(state.inspectedSessionId).toBe(sessions[1]!.id)
    expect(moveSessionHubHorizontal(state, 'left', false, 5, sessions)).toBe(state)
    expect(moveSessionHubHorizontal(state, 'right', false, 5, sessions).activeColumn).toBe('create')

    // Same-row hover must return the exact same state reference (zero redundant re-renders).
    const hoveredSame = hoverSessionHubItem(state, 'sessions', 1, sessions)
    expect(hoveredSame).toBe(state)
  })
})
