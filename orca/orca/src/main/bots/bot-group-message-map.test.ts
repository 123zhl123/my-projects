import { afterEach, expect, it } from 'vitest'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { BotGroupStore } from './bot-group-store'
import type { BotGroupRuntime } from './bot-group-runtime'
import type { BotGroup } from '../../shared/bots/bot-group'
import { mergeMessageMapTransfers } from '../../shared/bots/bot-group-message-map'
import { readBotGroupMessageMap } from './bot-group-message-map'

let db: OrchestrationDb | undefined
afterEach(() => db?.close())

it('reads actual peer mail before consumption, isolates topics and keeps answers out of owner replies', () => {
  db = new OrchestrationDb(':memory:')
  const store = new BotGroupStore(db.db)
  const turn = {
    botId: 'front',
    botName: '前端',
    avatar: 'mascot:A1',
    agent: 'codex' as const,
    sessionId: 'bot-group-member-front',
    operationId: 'op-front',
    reply: '已完成',
    replyAt: 2_000
  }
  const group: BotGroup = {
    id: 'group',
    name: '研发群',
    hostId: 'local',
    revision: 1,
    folder: '/group',
    folderWorkspaceId: 'fw',
    createdAt: 0,
    members: [{ botId: turn.botId, sessionId: turn.sessionId }],
    replyMode: { kind: 'all' },
    threads: [{ id: 'other-topic', createdAt: 0, members: [] }]
  }
  store.put(group)
  const root = store.append({
    id: 'root',
    groupId: group.id,
    author: { kind: 'owner' },
    text: 'WB00582 / 000582 / 58201',
    createdAt: 1_400,
    turns: [turn]
  })
  const other = store.append({
    id: 'other',
    groupId: group.id,
    threadId: 'other-topic',
    author: { kind: 'owner' },
    text: 'OTHER_TOPIC',
    createdAt: 1_600,
    turns: []
  })
  const send = (id: string, rootId: string, text: string) => {
    const mail = db!.admitBotRequest({
      rootKey: rootId,
      fromBotId: 'front',
      toBotId: 'back',
      purpose: 'question',
      depth: 1,
      record: JSON.stringify({
        group: {
          id: group.id,
          rootRequestId: rootId,
          rootSequence: rootId === root.id ? root.sequence : other.sequence,
          sourceSessionId: turn.sessionId,
          targetSessionId: 'bot-group-member-back'
        },
        fromBotId: 'front',
        fromBotName: '前端',
        toBotId: 'back',
        toBotName: '后端'
      }),
      message: {
        id,
        from: 'orca_session_id:front',
        to: 'orca_session_id:back',
        subject: 'question',
        body: text,
        type: 'question'
      }
    })
    expect(mail.kind).toBe('sent')
    db!.db.prepare('UPDATE messages SET created_at = ? WHERE id = ?').run('1970-01-01 00:00:01', id)
  }
  send('peer', root.id, '支持 taskId 吗？')
  send('unrelated', other.id, 'PRIVATE_OTHER_TOPIC')
  db.insertMessage({
    id: 'answer',
    from: 'orca_session_id:back',
    to: 'orca_session_id:front',
    subject: 'answer',
    body: '支持 000582',
    type: 'status',
    threadId: 'peer'
  })
  db.db
    .prepare('UPDATE messages SET created_at = ? WHERE id = ?')
    .run('1970-01-01 00:00:01', 'answer')
  db.insertMessage({
    id: 'wrong-direction',
    from: 'another-bot',
    to: 'orca_session_id:front',
    subject: 'internal',
    body: 'DO_NOT_LEAK',
    type: 'status',
    threadId: 'peer'
  })
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the reader uses only this real store, real database and bot list.
  const groups = {
    store,
    runtime: { getOrchestrationDb: () => db, bots: { list: () => [] } }
  } as unknown as BotGroupRuntime
  const before = db.db.prepare('SELECT count(*) AS n FROM messages').get()
  const page = readBotGroupMessageMap(groups, group.id)
  expect([...new Set(page.transfers.map((value) => value.rootId))]).toEqual(['root'])
  expect(page.transfers.map((value) => value.id)).toEqual([
    'root:to:front',
    'peer',
    'answer',
    'op-front:reply'
  ])
  expect(page.transfers.map((value) => value.text)).toEqual([
    'WB00582 / 000582 / 58201',
    '支持 taskId 吗？',
    '支持 000582',
    '已完成'
  ])
  expect(page.transfers[2]?.from).toMatchObject({ kind: 'bot', botId: 'back' })
  expect(page.transfers[2]?.to).toMatchObject({ kind: 'bot', botId: 'front' })
  expect(db.db.prepare('SELECT count(*) AS n FROM messages').get()).toEqual(before)
  expect(mergeMessageMapTransfers(page.transfers, page.transfers)).toEqual(page.transfers)
  expect(
    readBotGroupMessageMap(groups, group.id, 'other-topic').transfers.map((value) => value.text)
  ).toEqual(['PRIVATE_OTHER_TOPIC'])
})

it('keeps the chronological cursor and shows legacy replies without inventing a timestamp', () => {
  db = new OrchestrationDb(':memory:')
  const store = new BotGroupStore(db.db)
  const group: BotGroup = {
    id: 'room',
    name: '群',
    hostId: 'local',
    revision: 1,
    folder: '/room',
    folderWorkspaceId: 'fw',
    createdAt: 0,
    members: [],
    replyMode: { kind: 'all' }
  }
  store.put(group)
  for (let i = 0; i < 45; i++) {
    store.append({
      id: `post-${i}`,
      groupId: group.id,
      author: { kind: 'owner' },
      text: `消息 ${i}`,
      createdAt: i * 1000,
      turns: [
        {
          operationId: `op-${i}`,
          botId: 'bot',
          botName: 'Bot',
          avatar: null,
          agent: 'codex',
          sessionId: 's',
          reply: i === 44 ? '历史回复' : null
        }
      ]
    })
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only these three read dependencies are needed.
  const groups = {
    store,
    runtime: { getOrchestrationDb: () => db, bots: { list: () => [] } }
  } as unknown as BotGroupRuntime
  const page = readBotGroupMessageMap(groups, group.id)
  expect(page.hasEarlier).toBe(true)
  expect(page.transfers.find((value) => value.id === 'op-44:reply')?.at).toBeNull()
  expect(
    page.transfers
      .filter((value) => value.id === 'post-44:to:bot' || value.id === 'op-44:reply')
      .map((value) => value.id)
  ).toEqual(['post-44:to:bot', 'op-44:reply'])
  const older = readBotGroupMessageMap(groups, group.id, undefined, page.beforeSequence!)
  expect(older.hasEarlier).toBe(false)
  expect(
    mergeMessageMapTransfers(page.transfers, older.transfers).filter(
      (value) => value.kind === 'message'
    )
  ).toHaveLength(45)
  const greeting = page.transfers.find((value) => value.id === 'post-44:to:bot')!
  const answer = page.transfers.find((value) => value.id === 'op-44:reply')!
  const skewed = { ...answer, at: 1, order: 1 }
  expect(mergeMessageMapTransfers([skewed], [greeting]).map((value) => value.id)).toEqual([
    'post-44:to:bot',
    'op-44:reply'
  ])
  expect(mergeMessageMapTransfers([skewed], [greeting, answer]).map((value) => value.id)).toEqual([
    'post-44:to:bot',
    'op-44:reply'
  ])
})
