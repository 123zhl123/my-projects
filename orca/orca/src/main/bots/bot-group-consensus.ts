import type { z } from 'zod'
import type {
  BotGroupConsensusAdd,
  BotGroupConsensusUpdate
} from '../../shared/bots/bot-group-consensus'
import type { BotGroupRuntime } from './bot-group-runtime'
import { generateId } from '../runtime/orchestration/db/generated-id'

export function addBotGroupConsensus(
  groups: BotGroupRuntime,
  input: z.infer<typeof BotGroupConsensusAdd>
) {
  const group = groups.store.get(input.groupId)
  const message = input.source ? groups.store.operationMessage(input.source.operationId) : null
  const turn = message?.turns.find((turn) => turn.operationId === input.source?.operationId)
  if (input.source && (!message || message.groupId !== group.id || !turn)) {
    throw new Error('共识来源不属于当前群。')
  }
  const now = Date.now()
  const note = {
    id: generateId('consensus'),
    text: input.text,
    createdAt: now,
    updatedAt: now,
    ...(turn && message
      ? {
          source: {
            operationId: turn.operationId,
            botId: turn.botId,
            ...(message.threadId ? { threadId: message.threadId } : {})
          }
        }
      : {})
  }
  groups.store.setConsensus(group.id, [...(group.consensus ?? []), note])
  groups.changed(group.id)
  return { note }
}

export function updateBotGroupConsensus(
  groups: BotGroupRuntime,
  input: z.infer<typeof BotGroupConsensusUpdate>
) {
  const group = groups.store.get(input.groupId)
  const previous = group.consensus?.find((note) => note.id === input.id)
  if (!previous || previous.updatedAt !== input.updatedAt) {
    throw new Error('共识已更新或不存在，请刷新后重试。')
  }
  const note = {
    ...previous,
    ...(input.text === undefined ? {} : { text: input.text }),
    ...(input.retired === undefined ? {} : { retired: input.retired }),
    updatedAt: Math.max(Date.now(), previous.updatedAt + 1)
  }
  groups.store.setConsensus(
    group.id,
    group.consensus!.map((entry) => (entry.id === note.id ? note : entry))
  )
  groups.changed(group.id)
  return { note }
}
