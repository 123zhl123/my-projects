import * as z from 'zod'
import { AGENT_SESSION_MESSAGE_IMAGE_MAX_COUNT } from '../agent-session/agent-session-attachments'
import { isBotGroupMemberSession } from './bot-group'

const BotGroupMemberSessionId = z
  .string()
  .min(1)
  .refine((value) => isBotGroupMemberSession(value), 'Group member session id is required.')

const BotGroupMemberSessionRoom = z.object({
  groupId: z.string().min(1),
  threadId: z.string().min(1).optional(),
  botId: z.string().min(1),
  sessionId: BotGroupMemberSessionId
})

export const BotGroupMemberSessionSend = BotGroupMemberSessionRoom.extend({
  messageId: z.string().uuid(),
  text: z.string().trim().max(100_000),
  images: z
    .array(z.string().min(1).max(4096))
    .max(AGENT_SESSION_MESSAGE_IMAGE_MAX_COUNT, 'Group messages take up to 20 images.')
    .optional()
}).refine(
  (value) => value.text.length > 0 || (value.images?.length ?? 0) > 0,
  'Message text or image is required.'
)

export const BotGroupMemberSessionStop = BotGroupMemberSessionRoom
