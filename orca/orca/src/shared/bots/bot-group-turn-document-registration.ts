import * as z from 'zod'

export const BotGroupTurnDocumentRegister = z.object({
  groupId: z.string().min(1),
  operationId: z.string().min(1),
  path: z.string().min(1).max(4096),
  callerSessionId: z.string().min(1)
})

export const BotGroupTurnDetails = z.object({
  groupId: z.string().min(1),
  operationId: z.string().min(1)
})
