import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SyncDatabase from '../sqlite/sync-database'
import type { BotGroup } from '../../shared/bots/bot-group'
import {
  BotGroupMemberSessionSend,
  BotGroupMemberSessionStop
} from '../../shared/bots/bot-group-member-session-params'
import type { Bot } from '../../shared/bot-types'
import { BotGroupStore } from './bot-group-store'
import {
  sendBotGroupMemberSessionMessage,
  stopBotGroupMemberSession
} from './bot-group-member-direct'
import { assertGroupQueuedMessageAllowed } from './bot-group-delivery'
import { registerBotGroupTurnDocument } from './bot-group-turn-details'
import { groupPeerScope } from './bot-group-peer-requests'
import { noteBotGroupMemberReply } from './bot-group-latest'
import type { BotGroupRuntime } from './bot-group-runtime'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { AgentSessionAttachmentStore } from '../native-chat/agent-session-attachments/agent-session-attachment-store'
import { agentSessionAttachmentStoreRoot } from '../native-chat/agent-session-attachments/agent-session-attachment-references'
import { parseAgentSessionOperationTimestamp } from '../../shared/agent-session/lifecycle/operations/agent-session-host-authority'

const requireStructuredHostMock = vi.hoisted(() => vi.fn())
const handOffGroupMentionsMock = vi.hoisted(() => vi.fn())
const markUnreadMock = vi.hoisted(() => vi.fn())
const runtimeBotGroupsMock = vi.hoisted(() => vi.fn())
const attachmentStoreMock = vi.hoisted(() => ({ current: null as unknown }))
const attachmentClaimerMock = vi.hoisted(() => ({ current: null as unknown }))

vi.mock('./bot-chat-session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./bot-chat-session')>()),
  requireStructuredHost: requireStructuredHostMock
}))
vi.mock('./bot-group-mention-handoffs', () => ({
  handOffGroupMentions: handOffGroupMentionsMock
}))
vi.mock('./bot-group-runtime', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./bot-group-runtime')>()),
  markBotGroupRoomUnread: markUnreadMock,
  runtimeBotGroups: runtimeBotGroupsMock
}))
vi.mock('../native-chat/agent-session-attachments/agent-session-attachment-store-registry', () => ({
  getAgentSessionAttachmentStore: () => attachmentStoreMock.current,
  getAgentSessionAttachmentClaimer: () => attachmentClaimerMock.current
}))

const roots: string[] = []
const dbs: SyncDatabase[] = []

afterEach(() => {
  vi.clearAllMocks()
  attachmentStoreMock.current = null
  attachmentClaimerMock.current = null
  for (const db of dbs.splice(0)) {
    db.close()
  }
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

function makeBot(id: string, name: string, paused = false): Bot {
  return {
    id,
    name,
    hostId: 'local',
    folder: `bot-${id.toLowerCase()}`,
    folderWorkspaceId: `ws-${id}`,
    agent: 'codex',
    avatar: null,
    paused,
    notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
    members: [],
    slack: null,
    linear: null,
    github: null,
    chatSessionId: null,
    createdAt: 1,
    updatedAt: 1
  }
}

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'orca-group-member-direct-'))
  roots.push(root)
  const db = new SyncDatabase(join(root, 'groups.sqlite'))
  dbs.push(db)
  const store = new BotGroupStore(db)
  const botsList: Bot[] = [
    makeBot('001234', '项目管理 Bot'),
    makeBot('WB123456', '工程实现 Bot'),
    makeBot('123456', '评审验收 Bot', true)
  ]
  const group: BotGroup = {
    id: 'group-1',
    name: 'EvoBase研发群',
    hostId: 'local',
    revision: 3,
    folder: 'group-1',
    folderWorkspaceId: 'ws-group-1',
    createdAt: 1,
    members: [
      { botId: '001234', sessionId: 'bot-group-member-pm' },
      { botId: 'WB123456', sessionId: 'bot-group-member-eng' },
      { botId: '123456', sessionId: 'bot-group-member-review' }
    ],
    formerSessionIds: ['bot-group-member-former'],
    threads: [
      {
        id: 'thread-1',
        title: '登录重构',
        createdAt: 2,
        members: [
          { botId: '001234', sessionId: 'bot-group-member-thread-pm' },
          { botId: 'WB123456', sessionId: 'bot-group-member-thread-eng' }
        ]
      }
    ],
    replyMode: { kind: 'bot', botId: '001234' },
    managerBotId: '001234'
  }
  store.put(group)
  store.setConsensus(group.id, [
    { id: 'c1', text: '所有改动在当前本地分支进行', createdAt: 10, updatedAt: 10 }
  ])

  const send = vi.fn<
    (
      caller: { callerKey: string },
      request: {
        envelope: { sessionId: string; clientOperationId: string }
        delivery?: string
        personsMessage?: boolean
        body: { blocks: Array<{ type: string; text?: string; path?: string }> }
      }
    ) => Promise<{ ok: true; value: { clientMessageId: string } } | { ok: false; refusal: { message: string } }>
  >(async (_caller, request) => ({
    ok: true,
    value: { clientMessageId: request.envelope.clientOperationId }
  }))
  const cancel = vi.fn<
    (_caller: unknown, request: { envelope: { sessionId: string } }) => Promise<{ ok: boolean }>
  >(async () => ({ ok: true }))
  const operationWindow = vi.fn()
  const acceptedSendOfRow = vi.fn()
  const operationSent = vi.fn(async () => false)
  const host = {
    send,
    cancel,
    journalReads: vi.fn(async () => ({
      operationWindow,
      acceptedSendOfRow,
      operationSent
    })),
    deps: {
      store: {
        requireWritableRecord: vi.fn((sessionId: string) => ({
          lease: { runtimeFence: `fence:${sessionId}` }
        }))
      }
    }
  }
  requireStructuredHostMock.mockResolvedValue(host)

  let botsEnabled = true
  const groups = {
    store,
    queues: new Map<string, Promise<void>>(),
    deliveries: new Set<string>(),
    changed: vi.fn(),
    runtime: {
      bots: {
        list: () => botsList,
        enabled: () => botsEnabled
      }
    }
  } as unknown as BotGroupRuntime
  runtimeBotGroupsMock.mockReturnValue(groups)

  return {
    root,
    db,
    store,
    group,
    botsList,
    groups,
    host,
    send,
    cancel,
    operationWindow,
    acceptedSendOfRow,
    operationSent,
    setBotsEnabled: (value: boolean) => {
      botsEnabled = value
    }
  }
}

describe('BotGroupMemberSession Mode A direct chat and single-bot stop', () => {
  it('validates send and stop schemas strictly', () => {
    const validUuid = '11111111-1111-4111-8111-111111111111'
    expect(
      BotGroupMemberSessionSend.safeParse({
        groupId: 'g1',
        botId: '001234',
        sessionId: 'bot-group-member-abc',
        messageId: validUuid,
        text: '私聊一句'
      }).success
    ).toBe(true)
    expect(
      BotGroupMemberSessionSend.safeParse({
        groupId: 'g1',
        botId: 'WB123456',
        sessionId: 'bot-group-member-abc',
        messageId: validUuid,
        text: '',
        images: ['/tmp/a.png']
      }).success
    ).toBe(true)
    expect(
      BotGroupMemberSessionSend.safeParse({
        groupId: 'g1',
        botId: '123456',
        sessionId: 'bot-group-member-abc',
        messageId: validUuid,
        text: '   '
      }).success
    ).toBe(false)
    expect(
      BotGroupMemberSessionSend.safeParse({
        groupId: 'g1',
        botId: '123456',
        sessionId: 'not-a-member-session',
        messageId: validUuid,
        text: 'hi'
      }).success
    ).toBe(false)
    expect(
      BotGroupMemberSessionStop.safeParse({
        groupId: 'g1',
        botId: '001234',
        sessionId: 'not-a-member-session'
      }).success
    ).toBe(false)
  })

  it('delivers Mode A direct text + image to one member without touching shared room state and enforces idempotency', async () => {
    const { root, store, groups, send } = setup()
    const attachmentStore = new AgentSessionAttachmentStore(agentSessionAttachmentStoreRoot(root), {
      hasSession: () => true
    })
    const claim = vi.fn<(sessionId: string, body: unknown) => Promise<void>>(async () => {})
    attachmentStoreMock.current = attachmentStore
    attachmentClaimerMock.current = claim
    const localImage = join(root, 'local.png')
    writeFileSync(localImage, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))

    const messageId = '22222222-2222-4222-8222-222222222222'
    const first = await sendBotGroupMemberSessionMessage(
      groups,
      {
        groupId: 'group-1',
        botId: '001234',
        sessionId: 'bot-group-member-pm',
        messageId,
        text: '帮我单独看下 @工程实现 Bot 的改动',
        images: [localImage]
      },
      { local: true }
    )
    expect(first.ok).toBe(true)
    expect(first.sessionId).toBe('bot-group-member-pm')
    expect(parseAgentSessionOperationTimestamp(first.operationId)).not.toBeNull()
    expect(send).toHaveBeenCalledTimes(1)
    const sent = send.mock.calls[0]?.[1]
    expect(sent?.envelope.sessionId).toBe('bot-group-member-pm')
    expect(sent?.delivery).toBe('queue-if-active')
    expect(sent?.personsMessage).toBe(true)
    expect(sent?.envelope.clientOperationId).toBe(first.operationId)
    expect(sent?.body.blocks[0]?.text).toContain('群内私聊 · 仅此会话可见')
    expect(sent?.body.blocks[0]?.text).toContain('所有改动在当前本地分支进行')
    expect(sent?.body.blocks[0]?.text).toContain('帮我单独看下 @工程实现 Bot 的改动')
    expect(sent?.body.blocks[1]?.type).toBe('image-ref')
    expect(sent?.body.blocks[1]?.path).toContain(attachmentStore.rootDir)
    expect(claim).toHaveBeenCalledTimes(1)
    expect(claim.mock.calls[0][0]).toBe('bot-group-member-pm')

    // Public room store stays untouched.
    expect(store.roomMessages('group-1', undefined)).toEqual([])
    expect(store.listing()[0]?.latest).toBeUndefined()
    expect(store.directOperation(first.operationId)).toMatchObject({
      operationId: first.operationId,
      messageId,
      groupId: 'group-1',
      botId: '001234',
      sessionId: 'bot-group-member-pm'
    })

    // Idempotent replay does not send twice.
    const replay = await sendBotGroupMemberSessionMessage(groups, {
      groupId: 'group-1',
      botId: '001234',
      sessionId: 'bot-group-member-pm',
      messageId,
      text: '帮我单独看下 @工程实现 Bot 的改动'
    })
    expect(replay).toEqual({
      ok: true,
      operationId: first.operationId,
      sessionId: 'bot-group-member-pm',
      deduplicated: true
    })
    expect(send).toHaveBeenCalledTimes(1)

    // Reusing messageId for another member is refused.
    await expect(
      sendBotGroupMemberSessionMessage(groups, {
        groupId: 'group-1',
        botId: 'WB123456',
        sessionId: 'bot-group-member-eng',
        messageId,
        text: '碰撞'
      })
    ).rejects.toThrow('消息标识已被使用')
  })

  it('rejects paused bots, former sessions, and unregistered queued operations while admitting registered Mode A operations', async () => {
    const { store, groups, botsList } = setup()
    const validId = '33333333-3333-4333-8333-333333333333'

    await expect(
      sendBotGroupMemberSessionMessage(groups, {
        groupId: 'group-1',
        botId: '123456',
        sessionId: 'bot-group-member-review',
        messageId: validId,
        text: '暂停态不可发'
      })
    ).rejects.toThrow('暂停或不可用')

    await expect(
      sendBotGroupMemberSessionMessage(groups, {
        groupId: 'group-1',
        botId: '001234',
        sessionId: 'bot-group-member-former',
        messageId: validId,
        text: '退群历史会话不可发'
      })
    ).rejects.toThrow('不再有效')

    const queued = await sendBotGroupMemberSessionMessage(groups, {
      groupId: 'group-1',
      threadId: 'thread-1',
      botId: 'WB123456',
      sessionId: 'bot-group-member-thread-eng',
      messageId: validId,
      text: '排队消息'
    })

    expect(() =>
      assertGroupQueuedMessageAllowed(groups, 'bot-group-member-thread-eng', queued.operationId)
    ).not.toThrow()
    expect(() =>
      assertGroupQueuedMessageAllowed(groups, 'bot-group-member-pm', queued.operationId)
    ).toThrow('无法验证排队中的原始群组请求')
    expect(() =>
      assertGroupQueuedMessageAllowed(groups, 'bot-group-member-thread-eng', 'unregistered-op')
    ).toThrow('无法验证排队中的原始群组请求')

    // Pausing the bot later blocks queued drain.
    botsList[1] = { ...botsList[1], paused: true }
    expect(() =>
      assertGroupQueuedMessageAllowed(groups, 'bot-group-member-thread-eng', queued.operationId)
    ).toThrow('暂停或不可用')
    botsList[1] = { ...botsList[1], paused: false }

    // Deleting the thread cleans up its direct operations and blocks queued drain.
    store.deleteThread('group-1', 'thread-1')
    expect(store.directOperation(queued.operationId)).toBeNull()
    expect(() =>
      assertGroupQueuedMessageAllowed(groups, 'bot-group-member-thread-eng', queued.operationId)
    ).toThrow('无法验证排队中的原始群组请求')
  })

  it('never marks group unread, overwrites latest, or hands off @mentions when a Mode A turn ends, and blocks peer/doc calls cleanly', async () => {
    const { store, groups, operationWindow, acceptedSendOfRow } = setup()
    const directId = '44444444-4444-4444-8444-444444444444'
    const directSent = await sendBotGroupMemberSessionMessage(groups, {
      groupId: 'group-1',
      botId: '001234',
      sessionId: 'bot-group-member-pm',
      messageId: directId,
      text: '私聊测试'
    })

    operationWindow.mockResolvedValue({
      snapshot: {
        items: [
          {
            itemId: 'turn-item-1',
            revision: 1,
            sequence: 1,
            observedAt: 100,
            body: { kind: 'turn', turnId: 'turn-direct', state: 'completed', completedAt: 200 }
          },
          {
            itemId: 'msg-item-1',
            revision: 1,
            sequence: 2,
            observedAt: 150,
            turnScope: { kind: 'turn', turnItemId: 'turn-item-1' },
            body: {
              kind: 'message',
              role: 'assistant',
              blocks: [{ type: 'text', text: '@工程实现 Bot 请接手' }]
            }
          }
        ],
        submissions: [
          {
            clientMessageId: directSent.operationId,
            dispatchState: 'accepted',
            answeredInTurn: { turnItemId: 'turn-item-1' }
          }
        ]
      }
    })

    await noteBotGroupMemberReply({} as OrcaRuntimeService, 'bot-group-member-pm', 'turn-direct')
    expect(markUnreadMock).not.toHaveBeenCalled()
    expect(handOffGroupMentionsMock).not.toHaveBeenCalled()
    expect(store.listing()[0]?.latest).toBeUndefined()
    expect(store.roomMessages('group-1', undefined)).toEqual([])

    // Peer request and public document registration during Mode A turn return clear Chinese errors.
    acceptedSendOfRow.mockResolvedValue({ clientMessageId: directSent.operationId })
    await expect(
      groupPeerScope(groups, 'bot-group-member-pm', 'WB123456', 'msg-item-1')
    ).rejects.toThrow('群内私聊仅在此会话可见')
    await expect(
      registerBotGroupTurnDocument(groups, {
        groupId: 'group-1',
        operationId: directSent.operationId,
        callerSessionId: 'bot-group-member-pm',
        path: '/tmp/doc.md'
      })
    ).rejects.toThrow('群内私聊回合不关联群聊公屏消息')

    // Contrast: a real public group turn still marks unread and updates latest.
    store.append({
      id: 'pub-msg-1',
      groupId: 'group-1',
      author: { kind: 'owner' },
      text: '群公屏消息',
      createdAt: 300,
      turns: [
        {
          operationId: 'pub-op-1',
          botId: '001234',
          botName: '项目管理 Bot',
          avatar: null,
          agent: 'codex',
          sessionId: 'bot-group-member-pm'
        }
      ]
    })
    operationWindow.mockResolvedValue({
      snapshot: {
        items: [
          {
            itemId: 'turn-item-pub',
            revision: 1,
            sequence: 3,
            observedAt: 310,
            body: { kind: 'turn', turnId: 'turn-pub', state: 'completed', completedAt: 320 }
          },
          {
            itemId: 'msg-item-pub',
            revision: 1,
            sequence: 4,
            observedAt: 315,
            turnScope: { kind: 'turn', turnItemId: 'turn-item-pub' },
            body: {
              kind: 'message',
              role: 'assistant',
              blocks: [{ type: 'text', text: '公屏已收到' }]
            }
          }
        ],
        submissions: [
          {
            clientMessageId: 'pub-op-1',
            dispatchState: 'accepted',
            answeredInTurn: { turnItemId: 'turn-item-pub' }
          }
        ]
      }
    })
    await noteBotGroupMemberReply({} as OrcaRuntimeService, 'bot-group-member-pm', 'turn-pub')
    expect(markUnreadMock).toHaveBeenCalledTimes(1)
    expect(store.listing()[0]?.latest?.text).toBe('公屏已收到')
  })

  it('stops only the target member session without touching stoppedThroughSequence or other members', async () => {
    const { store, groups, cancel } = setup()
    const before = store.get('group-1')

    const result = await stopBotGroupMemberSession(groups, {
      groupId: 'group-1',
      botId: '001234',
      sessionId: 'bot-group-member-pm'
    })
    expect(result).toEqual({ ok: true })
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(cancel.mock.calls[0]?.[1].envelope.sessionId).toBe('bot-group-member-pm')

    const after = store.get('group-1')
    expect(after.revision).toBe(before.revision)
    expect(after.members).toEqual(before.members)
    expect(after.members.every((member) => member.stoppedThroughSequence === undefined)).toBe(true)

    // Stopped bot can immediately receive subsequent Mode A messages.
    const nextId = '55555555-5555-4555-8555-555555555555'
    const resumed = await sendBotGroupMemberSessionMessage(groups, {
      groupId: 'group-1',
      botId: '001234',
      sessionId: 'bot-group-member-pm',
      messageId: nextId,
      text: '停止后继续对话'
    })
    expect(resumed.ok).toBe(true)
    expect(resumed.sessionId).toBe('bot-group-member-pm')
    expect(parseAgentSessionOperationTimestamp(resumed.operationId)).not.toBeNull()

    // Stopping a paused bot or retired session is refused.
    await expect(
      stopBotGroupMemberSession(groups, {
        groupId: 'group-1',
        botId: '123456',
        sessionId: 'bot-group-member-review'
      })
    ).rejects.toThrow('暂停或不可用')
    await expect(
      stopBotGroupMemberSession(groups, {
        groupId: 'group-1',
        botId: '001234',
        sessionId: 'bot-group-member-former'
      })
    ).rejects.toThrow('不再有效')
  })
})
