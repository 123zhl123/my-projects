import * as z from 'zod'
import { BotAgentReadSchema } from '../bot-types'

export const BOT_GROUP_REMOTE_SESSION_CAPABILITY = 'bots.group-remote-session.v1'
export const BotGroupRemoteSessionPrepare = z.object({
  conversationId: z.string().min(1).max(128),
  groupId: z.string().min(1).max(128),
  threadId: z.string().min(1).max(128).optional(),
  groupName: z.string().min(1).max(128),
  botId: z.string().min(1).max(128),
  requestId: z.string().min(1).max(128)
})
export const BotGroupRemoteTurnRead = BotGroupRemoteSessionPrepare.pick({
  conversationId: true,
  requestId: true,
  botId: true
})
export const BotGroupRemoteSessionReceipt = z.object({
  conversationId: z.string().min(1),
  sessionId: z.string().regex(/^bot-remote-group-[a-f0-9]{40}$/),
  pairingRevision: z.number().int().nonnegative()
})
export const BotGroupRemoteTurnDetails = z.object({
  sessionId: BotGroupRemoteSessionReceipt.shape.sessionId,
  groupId: z.string(),
  threadId: z.string().optional(),
  botId: z.string(),
  requestId: z.string(),
  botName: z.string(),
  agent: BotAgentReadSchema,
  folderWorkspaceId: z.string(),
  folderPath: z.string(),
  documents: z.array(z.object({ name: z.string(), path: z.string() })),
  documentsState: z.enum(['ready', 'running', 'unavailable'])
})

export type BotGroupRemoteTurnDetails = z.infer<typeof BotGroupRemoteTurnDetails>

export const BotGroupRemoteTurnLookup = z.object({
  groupId: z.string().min(1),
  requestId: z.string().min(1)
})
