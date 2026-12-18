import * as z from 'zod'
import { requiredString } from './rpc-param-primitives'

export const BotChatMessageMapRead = z.object({
  botId: requiredString('Missing bot id'),
  chatId: requiredString('Missing chat id')
})
export type BotChatMessageMapParams = z.infer<typeof BotChatMessageMapRead>
