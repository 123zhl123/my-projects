import { afterEach, expect, it } from 'vitest'
import { BotGroupSchema } from '../../shared/bots/bot-group-schema'
import {
  botGroupRoom,
  botGroupRoomMembers,
  botGroupActiveMemberOf
} from '../../shared/bots/bot-group'
import { botGroupAudience } from '../../shared/bots/bot-group-mentions'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { BotGroupStore } from './bot-group-store'
import type { BotGroupRuntime } from './bot-group-runtime'
import { updateBotGroupTopicMember } from './bot-group-topic-members'

const databases: OrchestrationDb[] = []
afterEach(() => databases.splice(0).forEach((db) => db.close()))

const remote = {
  environmentId: 'peer',
  botId: 'remote-bot',
  chatSessionId: 'remote-chat',
  computer: 'Peer',
  joinedAfter: 0,
  name: '远端 Bot',
  avatar: null,
  agent: 'codex' as const
}
function group() {
  return BotGroupSchema.parse({
    id: 'group',
    name: '群组',
    hostId: 'local',
    revision: 1,
    folder: 'group-test',
    folderWorkspaceId: 'home',
    createdAt: 1,
    members: [
      { botId: 'WB123456', sessionId: 'a-main' },
      { botId: '001234', sessionId: 'b-main' }
    ],
    remoteMembers: [remote],
    threads: [
      {
        id: 'topic-one',
        createdAt: 2,
        members: [
          { botId: 'WB123456', sessionId: 'a-one' },
          { botId: '001234', sessionId: 'b-one' }
        ]
      },
      {
        id: 'topic-two',
        createdAt: 3,
        members: [
          { botId: 'WB123456', sessionId: 'a-two' },
          { botId: '001234', sessionId: 'b-two' }
        ]
      }
    ],
    replyMode: { kind: 'bot', botId: 'WB123456' }
  })
}

it('isolates topic departures from the default roster, other topics and message audiences', () => {
  const saved = group()
  saved.topicExcludedMembers = {
    main: ['WB123456', 'remote:peer:remote-bot'],
    'topic-one': ['001234']
  }
  const restored = BotGroupSchema.parse(JSON.parse(JSON.stringify(saved)))
  const main = botGroupRoom(restored, undefined)
  expect(main.members.map((m) => m.botId)).toEqual(['001234'])
  expect(main.remoteMembers).toEqual([])
  expect(main.replyMode).toEqual({ kind: 'mentions' })
  expect(botGroupRoom(restored, 'topic-one').members.map((m) => m.botId)).toEqual(['WB123456'])
  expect(botGroupRoom(restored, 'topic-two').members.map((m) => m.botId)).toEqual([
    'WB123456',
    '001234'
  ])
  expect(restored.members).toEqual(saved.members)
  expect(botGroupActiveMemberOf([restored], 'a-main')).toBeNull()
  expect(botGroupActiveMemberOf([restored], 'b-one')).toBeNull()
  expect(botGroupActiveMemberOf([restored], 'a-two')?.threadId).toBe('topic-two')
  expect(
    botGroupRoomMembers(restored)
      .flat()
      .map((m) => m.sessionId)
  ).toEqual(['b-main', 'a-one', 'a-two', 'b-two'])
  expect(
    botGroupAudience('@everyone 接着讨论', main, [
      { id: 'WB123456', name: 'A' },
      { id: '001234', name: 'B' }
    ])
  ).toEqual(['001234'])
  expect(() => botGroupAudience('@A 接着讨论', main, [{ id: 'WB123456', name: 'A' }])).toThrow()
})

it('persists remote departures and stops only that topic’s outstanding questions; rejoining does not replay them', async () => {
  const db = new OrchestrationDb(':memory:')
  databases.push(db)
  const store = new BotGroupStore(db.db)
  store.put(group())
  for (const threadId of ['topic-one', 'topic-two']) {
    store.append({
      id: threadId,
      groupId: 'group',
      threadId,
      author: { kind: 'owner' },
      text: '@远端 Bot 问题',
      createdAt: 4,
      turns: [],
      remoteAsks: [{ ...remote, requestId: `ask-${threadId}`, state: 'sent' }]
    })
  }
  const groups = { store, queues: new Map(), changed: () => {} } as unknown as BotGroupRuntime
  await updateBotGroupTopicMember(groups, {
    groupId: 'group',
    revision: 1,
    threadId: 'topic-one',
    memberId: 'remote:peer:remote-bot',
    present: false
  })
  expect(store.get('group').remoteMembers).toEqual([remote])
  expect(store.room('group', 'topic-one').remoteMembers).toEqual([])
  expect(store.room('group', 'topic-two').remoteMembers).toEqual([remote])
  expect(store.message('topic-one')!.remoteAsks![0].stopped).toBe(true)
  expect(store.message('topic-two')!.remoteAsks![0].stopped).toBeUndefined()
  await expect(
    updateBotGroupTopicMember(groups, {
      groupId: 'group',
      revision: 1,
      memberId: 'WB123456',
      present: false
    })
  ).rejects.toThrow()
  await updateBotGroupTopicMember(groups, {
    groupId: 'group',
    revision: 2,
    threadId: 'topic-one',
    memberId: 'remote:peer:remote-bot',
    present: true
  })
  expect(store.room('group', 'topic-one').remoteMembers).toEqual([remote])
  expect(store.message('topic-one')!.remoteAsks![0].stopped).toBe(true)
})

it('keeps topic overrides through an older writer and allows deliberate clearing', () => {
  const db = new OrchestrationDb(':memory:')
  databases.push(db)
  const store = new BotGroupStore(db.db)
  store.put({ ...group(), topicExcludedMembers: { main: ['001234'] } })
  db.db
    .prepare(
      "UPDATE bot_groups SET record = json_remove(record, '$.topicExcludedMembers') WHERE id = ?"
    )
    .run('group')
  expect(store.get('group').topicExcludedMembers).toEqual({ main: ['001234'] })
  store.put({ ...store.get('group'), topicExcludedMembers: {} })
  expect(store.room('group', undefined).members.map((m) => m.botId)).toEqual(['WB123456', '001234'])
})
