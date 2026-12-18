import { expect, it } from 'vitest'
import { messageMapRounds } from './message-map-rounds'
import type { MessageMapActor, MessageMapTransfer } from './bot-group-message-map'

const owner: MessageMapActor = { kind: 'owner', id: 'owner', name: '我' }
const bot = (id: string): MessageMapActor => ({ kind: 'bot', botId: id, botName: id, avatar: null })
const manager = bot('manager'),
  front = bot('front'),
  back = bot('back')
const transfer = (
  id: string,
  rootId: string,
  from: MessageMapActor,
  to: MessageMapActor,
  order: number,
  after: string[] = []
): MessageMapTransfer => ({
  id,
  rootId,
  from,
  to,
  order,
  after,
  text: id,
  at: order,
  kind: from.kind === 'owner' ? 'message' : 'reply'
})

it('keeps late replies in their original user round and preserves the recorded branches', () => {
  const records = [
    transfer('a-front', 'a', owner, front, 1),
    transfer('a-manager', 'a', owner, manager, 1),
    transfer('manager-answer', 'a', manager, owner, 2, ['a-manager']),
    transfer('b-manager', 'b', owner, manager, 3),
    transfer('handoff', 'a', manager, back, 4, ['manager-answer']),
    transfer('back-answer', 'a', back, manager, 5, ['handoff']),
    transfer('b-answer', 'b', manager, owner, 6, ['b-manager'])
  ]
  const rounds = messageMapRounds(records.toReversed())
  expect(rounds.map((round) => round.id)).toEqual(['a', 'b'])
  expect(rounds[0]?.rows.map((row) => [row.transfer.id, row.depth])).toEqual([
    ['a-front', 0],
    ['a-manager', 0],
    ['manager-answer', 1],
    ['handoff', 2],
    ['back-answer', 3]
  ])
  expect(rounds[1]?.rows.map((row) => row.transfer.id)).toEqual(['b-manager', 'b-answer'])
  expect(rounds[0]?.question?.from.kind).toBe('owner')
})

it('keeps an earlier-page continuation without inventing an owner message or a parent', () => {
  const records = [
    transfer('peer', 'older-root', front, back, 10),
    transfer('unrelated', 'older-root', manager, front, 11)
  ]
  const round = messageMapRounds(records)[0]
  expect(round?.question).toBeUndefined()
  expect(round?.rows.map((row) => row.depth)).toEqual([0, 0])
  const earlier = transfer('original', 'older-root', owner, front, 1)
  expect(messageMapRounds([...records, earlier])[0]?.question?.id).toBe('original')
})
