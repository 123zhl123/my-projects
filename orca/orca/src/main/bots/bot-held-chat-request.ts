// A request bound for a chat whose last turn stopped at a usage limit queues there, and the sender is
// told why it waits. After any other failure the request runs as the chat's next turn.
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { chatHoldsAgentMail } from './bot-chat-mail-hold'
import { botRequestSentNext, type BotRequestRecord } from './bot-request-view'

/** A chat a usage-limited turn holds; `home` when it is the bot's Home Chat. */
export type HeldChat = { chat: string; home: boolean }

/** The chat a request goes to, when a usage-limited turn holds it; null when none does. */
export async function failureHeldChat(
  runtime: OrcaRuntimeService,
  chat: string | null,
  home: boolean
): Promise<HeldChat | null> {
  return chat && (await chatHoldsAgentMail(runtime, chat)) ? { chat, home } : null
}

/** The sender's next step: when a usage limit holds the chat, that the request waits and what
 *  unblocks it, instead of saying the bot has it. */
export function heldChatSentNext(
  record: BotRequestRecord,
  held: HeldChat | null | undefined
): string {
  if (!held) {
    return botRequestSentNext(record)
  }
  const bot = record.toBotName
  const chat = held.home ? '主聊天' : `会话 ${held.chat}`
  const waits = `${bot} 的${chat}因达到使用额度上限而停止，该请求已排队但尚未开始。会话继续时才会执行：开启自动继续后会在额度重置时恢复，否则由 ${bot} 的用户手动继续。`
  return record.purpose === 'status'
    ? `${waits}此类通知不返回答复。`
    : `${waits}执行后会照常返回答复。用一句话向提问者说明正在等待额度恢复或用户继续。`
}
