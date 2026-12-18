import { expect, it } from 'vitest'
import { agentChatActivity, aggregateAgentChatActivity } from './agent-chat-activity'

it('retains each completed turn until its own acknowledgement, without redating it on metadata writes', () => {
  const completed = { status: 'idle' as const, statusStartedAt: 200, updatedAt: 300 }
  const renamed = { ...completed, updatedAt: 900 }
  expect(agentChatActivity({ status: null }, 0)).toEqual({ status: null, unread: false })
  expect(agentChatActivity({ status: 'working', statusStartedAt: 100 }, 0)).toEqual({
    status: 'working',
    unread: false
  })
  expect(agentChatActivity(completed, 100)).toEqual({ status: 'done', unread: true })
  expect(agentChatActivity(renamed, 200)).toEqual({ status: null, unread: false })
  expect(agentChatActivity({ ...completed, statusStartedAt: 1000 }, 200)).toEqual({
    status: 'done',
    unread: true
  })
  expect(agentChatActivity({ status: 'idle' }, 0)).toEqual({ status: null, unread: false })
})

it('keeps unread siblings when another chat is read and prioritizes attention and live work in a folded directory', () => {
  const completed = { status: 'idle' as const, statusStartedAt: 200 }
  const unread = agentChatActivity(completed, 100)
  const read = agentChatActivity(completed, 200)
  const working = agentChatActivity({ status: 'working' }, 0)
  const attention = agentChatActivity(
    { status: 'idle', statusStartedAt: 200, awaitsAnswer: true },
    0
  )
  expect(aggregateAgentChatActivity([read, unread])).toEqual({ status: 'done', unread: true })
  expect(aggregateAgentChatActivity([unread, working])).toEqual({ status: 'working', unread: true })
  expect(aggregateAgentChatActivity([working, attention])).toEqual({
    status: 'attention',
    unread: true
  })
  expect(aggregateAgentChatActivity([read, read])).toEqual({ status: null, unread: false })
})
