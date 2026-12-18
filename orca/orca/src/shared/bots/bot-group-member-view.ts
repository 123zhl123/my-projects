import * as z from 'zod'
import { BotAgentReadSchema, BotNameSchema } from '../bot-types'
import type { BotGroup } from './bot-group-schema'

const PREFIX = 'bot-group-transcript-view:'
const RefSchema = z
  .object({
    groupId: z.string().min(1).max(128),
    threadId: z.string().min(1).max(128).optional(),
    botId: z.string().min(1).max(128),
    sessionId: z
      .string()
      .regex(/^bot-group-member-[a-zA-Z0-9-]+$/)
      .max(256),
    botName: BotNameSchema,
    agent: BotAgentReadSchema
  })
  .strict()

export type BotGroupMemberView = z.infer<typeof RefSchema>

export function botGroupMemberViewId(ref: BotGroupMemberView): string {
  return PREFIX + encodeURIComponent(JSON.stringify(RefSchema.parse(ref)))
}

export function parseBotGroupMemberViewId(value: string): BotGroupMemberView | null {
  if (!value.startsWith(PREFIX)) {
    return null
  }
  try {
    return (
      RefSchema.safeParse(JSON.parse(decodeURIComponent(value.slice(PREFIX.length)))).data ?? null
    )
  } catch {
    return null
  }
}

export function botGroupMemberViewBelongs(group: BotGroup, ref: BotGroupMemberView): boolean {
  if (group.id !== ref.groupId) {
    return false
  }
  const room = ref.threadId ? group.threads?.find((thread) => thread.id === ref.threadId) : group
  return (
    !!room &&
    (room.members.some(
      (member) => member.botId === ref.botId && member.sessionId === ref.sessionId
    ) ||
      room.formerSessionIds?.includes(ref.sessionId) === true)
  )
}
