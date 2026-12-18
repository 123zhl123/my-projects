import { afterEach, expect, it } from 'vitest'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { BotGroupStore } from './bot-group-store'
import { BotGroupDelete, type BotGroup } from '../../shared/bots/bot-group'

const databases: OrchestrationDb[] = []
afterEach(() => databases.splice(0).forEach((db) => db.close()))

it('atomically deletes one topic and its delivery links while preserving other rooms and group state', () => {
  const database = new OrchestrationDb(':memory:')
  databases.push(database)
  const store = new BotGroupStore(database.db)
  const group: BotGroup = {
    id: 'group',
    name: 'Crew',
    hostId: 'local',
    revision: 1,
    folder: 'crew',
    folderWorkspaceId: 'crew-home',
    createdAt: 1,
    members: [],
    consensus: [],
    replyMode: { kind: 'all' },
    topicExcludedMembers: { remove: ['bot-0'], keep: ['bot-1'] },
    threads: ['remove', 'keep'].map((id) => ({ id, createdAt: 1, members: [] }))
  }
  store.put(group)
  store.put({ ...group, id: 'other' })
  for (const [id, groupId, threadId] of [
    ['home', 'group', undefined],
    ['remove', 'group', 'remove'],
    ['keep', 'group', 'keep'],
    ['other', 'other', 'remove']
  ] as const) {
    store.append(
      {
        id,
        groupId,
        threadId,
        author: { kind: 'owner' },
        text: id,
        createdAt: 1,
        turns: [
          {
            botId: 'bot-0',
            botName: 'Bot',
            avatar: null,
            agent: 'codex',
            sessionId: `session-${id}`,
            operationId: `op-${id}`
          }
        ]
      },
      new Map([[`op-${id}`, 'pending body']])
    )
    store.bindWorker(`worker-${id}`, `op-${id}`)
  }
  expect(store.deleteThread('group', 'remove')).toEqual([])
  expect(store.get('group')).toEqual({
    ...group,
    revision: 2,
    threads: [{ id: 'keep', createdAt: 1, members: [] }],
    topicExcludedMembers: { keep: ['bot-1'] }
  })
  expect(store.messages('group').map((message) => message.id)).toEqual(['home', 'keep'])
  expect(store.message('other')?.threadId).toBe('remove')
  expect(store.pending().map(({ message }) => message.id)).toEqual(['home', 'keep', 'other'])
  expect(store.workerOperation('worker-remove')).toBeNull()
  expect(store.operationMessage('op-remove')).toBeNull()
  expect(store.workerOperation('worker-keep')).toBe('op-keep')
  expect(() => store.deleteThread('group', 'missing')).toThrow('Group thread not found.')
  expect(store.get('group').revision).toBe(2)
})

it('refuses a misspelled topic selector instead of treating it as a whole-group deletion', () => {
  expect(() => BotGroupDelete.parse({ groupId: 'group', threadID: 'topic' })).toThrow()
  expect(() => BotGroupDelete.parse({ groupId: 'group', threadId: '' })).toThrow()
  expect(BotGroupDelete.parse({ groupId: 'group', threadId: 'topic' })).toEqual({
    groupId: 'group',
    threadId: 'topic'
  })
  expect(BotGroupDelete.parse({ groupId: 'group' })).toEqual({ groupId: 'group' })
})
