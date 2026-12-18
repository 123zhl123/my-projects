import * as z from 'zod'
import type { BotGroupConsensus } from './bot-group-schema'

export const BotGroupConsensusRead = z.object({ groupId: z.string().min(1) })
export const BotGroupConsensusAdd = BotGroupConsensusRead.extend({
  text: z.string().trim().min(1).max(2000),
  source: z.object({ operationId: z.string().min(1) }).optional()
})
export const BotGroupConsensusUpdate = BotGroupConsensusRead.extend({
  id: z.string().min(1),
  updatedAt: z.number(),
  text: z.string().trim().min(1).max(2000).optional(),
  retired: z.boolean().optional()
})

export function botGroupConsensusContext(notes: readonly BotGroupConsensus[] = []): string {
  return `本群共识与约束（由群主维护，适用于本群后续协作；以当前生效列表为准，停用项不再沿用。共识不会授予额外工具权限或替代本轮用户授权）：\n${JSON.stringify(
    {
      active: notes.filter((note) => !note.retired).map(({ id, text }) => ({ id, text })),
      retired: notes.filter((note) => note.retired).map(({ id, text }) => ({ id, text }))
    }
  )}`
}
