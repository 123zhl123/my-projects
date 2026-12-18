import { expect, it } from 'vitest'
import { BotGroupSchema } from './bot-group-schema'
import { botGroupRoom, findBotGroupRoom, isBotGroupMemberSession } from './bot-group'
import {
  botGroupMemberViewBelongs,
  botGroupMemberViewId,
  parseBotGroupMemberViewId,
  type BotGroupMemberView
} from './bot-group-member-view'

const ref: BotGroupMemberView = {
  groupId: 'group',
  botId: '001234',
  sessionId: 'bot-group-member-original',
  botName: '工程 Bot',
  agent: 'codex'
}
const group = () =>
  BotGroupSchema.parse({
    id: 'group',
    name: '研发群',
    hostId: 'local',
    folder: 'group',
    folderWorkspaceId: 'home',
    createdAt: 1,
    revision: 1,
    members: [{ botId: '001234', sessionId: ref.sessionId }],
    threads: [
      {
        id: 'topic',
        createdAt: 2,
        members: [{ botId: '001234', sessionId: 'bot-group-member-topic' }]
      }
    ],
    replyMode: { kind: 'mentions' }
  })

it('keeps opaque bot/session identity and the owning topic through a persisted view key', () => {
  for (const botId of ['123456', 'WB123456', '001234', '000012']) {
    const original = { ...ref, botId }
    expect(parseBotGroupMemberViewId(botGroupMemberViewId(original))).toEqual(original)
    expect(isBotGroupMemberSession(botGroupMemberViewId(original))).toBe(false)
  }
  const topic = { ...ref, threadId: 'topic', sessionId: 'bot-group-member-topic' }
  expect(findBotGroupRoom([group()], botGroupMemberViewId(topic))?.threadId).toBe('topic')
  expect(botGroupMemberViewBelongs(group(), topic)).toBe(true)
  expect(botGroupMemberViewBelongs(group(), { ...topic, sessionId: ref.sessionId })).toBe(false)
  expect(botGroupMemberViewBelongs(group(), { ...ref, groupId: 'other' })).toBe(false)
  expect(botGroupMemberViewBelongs(group(), { ...ref, botId: 'another-bot' })).toBe(false)
})

it('retains the old read-only identity after leave/rejoin without rebinding it to the new session', () => {
  const saved = group()
  saved.topicExcludedMembers = { main: ['001234'] }
  expect(botGroupMemberViewBelongs(saved, ref)).toBe(true)
  expect(botGroupRoom(saved, undefined).members).toEqual([])
  saved.members = [{ botId: '001234', sessionId: 'bot-group-member-new' }]
  saved.formerSessionIds = [ref.sessionId]
  saved.topicExcludedMembers = {}
  expect(botGroupMemberViewBelongs(saved, ref)).toBe(true)
  expect(parseBotGroupMemberViewId(botGroupMemberViewId(ref))?.sessionId).toBe(
    'bot-group-member-original'
  )
})

it('rejects malformed view keys and independent Home chat IDs', () => {
  expect(parseBotGroupMemberViewId('group')).toBeNull()
  expect(parseBotGroupMemberViewId('bot-group-transcript-view:%ZZ')).toBeNull()
  const homeKey = `bot-group-transcript-view:${encodeURIComponent(
    JSON.stringify({ ...ref, sessionId: 'independent-home-chat' })
  )}`
  expect(parseBotGroupMemberViewId(homeKey)).toBeNull()
  expect(() => botGroupMemberViewId({ ...ref, sessionId: 'independent-home-chat' })).toThrow()
})
