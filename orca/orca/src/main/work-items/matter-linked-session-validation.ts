import { z } from 'zod'
import { LIGHTWEIGHT_AGENTS } from '../../shared/agent-session/lightweight-agents'

const id = z.string().trim().min(1).max(1024)
const timestamp = z.number().int().positive().max(8640000000000000)
const matterLinkedSessionDetails = z.object({
  id,
  hostId: id,
  targetId: id,
  targetName: z.string().trim().min(1).max(200),
  sessionId: id,
  sessionTitle: z.string().trim().min(1).max(200),
  threadId: id.optional(),
  mentionBotName: z.string().trim().min(1).max(200).optional(),
  model: z.string().trim().min(1).max(200).optional(),
  reasoningEffort: z.string().trim().min(1).max(100).optional(),
  createdAt: timestamp
})
export const matterLinkedSessionSchema = z.discriminatedUnion('targetKind', [
  matterLinkedSessionDetails.extend({ targetKind: z.literal('bot') }),
  matterLinkedSessionDetails.extend({ targetKind: z.literal('group') }),
  matterLinkedSessionDetails.extend({
    targetKind: z.literal('agent'),
    agent: z.enum(LIGHTWEIGHT_AGENTS),
    workspaceId: id
  })
])
