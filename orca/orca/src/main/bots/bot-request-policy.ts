// Whether one bot (or anything acting for one) may mail another: the rules Orca applies at the
// receiving bot, whatever address named it. Each refusal is one sentence that says what to do instead.
// Whom the request is for travels with it as information and never refuses it: every bot runs as the owner.
import type { Bot } from '../../shared/bot-types'
import { botAddressArgument, botOfAddress, botSendTarget } from '../../shared/bot-roster'
import type { CachedPairedBotRoster } from './paired-bot-rosters'

/** A bot takes these kinds of mail from outside itself; status is information, with no job in it. */
export const BOT_REQUEST_PURPOSES = ['status', 'handoff', 'question'] as const
export type BotRequestPurpose = (typeof BOT_REQUEST_PURPOSES)[number]

/** Status informs: nothing comes back, so Orca never waits on it or tells its sender how it ended. */
export function awaitsAnswer(purpose: BotRequestPurpose): boolean {
  return purpose !== 'status'
}

export type BotRequestRefusal = { code: BotRequestRefusalCode; message: string }
export type BotRequestRefusalCode =
  | 'bots_disabled'
  | 'bot_not_found'
  | 'bot_chat_not_found'
  | 'bot_paused'
  | 'bot_self'
  | 'bot_request_type'
  | 'bot_request_worker'

type TargetBot = Pick<Bot, 'id' | 'name' | 'paused'>

export function isBotRequestPurpose(type: string | undefined): type is BotRequestPurpose {
  return BOT_REQUEST_PURPOSES.some((purpose) => purpose === type)
}

/** Why an address names no one here, listing who is. Given `paired`, a send's miss also names the
 *  paired computers last read to have that name, with the `--on` that reaches each. */
export function botNotFound(
  name: string,
  bots: readonly Pick<Bot, 'name'>[],
  paired?: readonly CachedPairedBotRoster[]
): BotRequestRefusal {
  const elsewhere = paired ? pairedSendsTo(name, paired) : null
  if (elsewhere) {
    return { code: 'bot_not_found', message: elsewhere }
  }
  const here =
    bots.length === 0
      ? `本机没有名为 ${name} 的 Bot，也没有其他 Bot；请自行处理，或告知提问者可以找谁。`
      : `本机没有名为 ${name} 的 Bot（本机 Bot：${bots.map((bot) => botAddressArgument(bot.name)).join(', ')}）；请从中选择，或自行处理。`
  return {
    code: 'bot_not_found',
    message: paired ? `${here} 联系配对电脑上的 Bot 时，须在 --to 前加 --on <computer>。` : here
  }
}

// Read from the cache only: a send never waits on a paired computer to refuse.
function pairedSendsTo(name: string, paired: readonly CachedPairedBotRoster[]): string | null {
  const matches = paired.flatMap(({ server, bots }) => {
    const match = botOfAddress(bots, name)
    return match ? [{ name: match.name, server }] : []
  })
  if (matches.length === 0) {
    return null
  }
  const sends = matches.map(
    (match) =>
      `${match.name} 位于 ${match.server.name}：请使用 ${botSendTarget(botAddressArgument(match.name), match.server)}`
  )
  return `本机没有名为 ${name} 的 Bot。${sends.join('; ')}。`
}

export const BOT_REQUEST_TYPE_REFUSAL: BotRequestRefusal = {
  code: 'bot_request_type',
  message:
    'Bot 支持 --type status（仅通知，无任务、不返回回复）、--type question（向你回答）或 --type handoff（接手工作），请选一种重新发送。'
}

export const BOT_REQUEST_WORKER_HANDOFF_REFUSAL: BotRequestRefusal = {
  code: 'bot_request_worker',
  message:
    '是否移交工作由启动你的 Bot 决定，请向它汇报；仅需答案或通知时可发送 --type question 或 --type status。'
}

export const BOT_REQUEST_GROUP_WORKER_REFUSAL: BotRequestRefusal = {
  code: 'bot_request_worker',
  message: '群聊中的 Bot 通过群聊各自的会话交流，请向启动你的 Bot 汇报。'
}

export type BotRequestCheck = {
  enabled: boolean
  target: TargetBot
  /** The bot the sender acts for; null for the owner's own agents. */
  senderBotId: string | null
  /** Whether the mail names a chat other than the sending one: a bot's other chats are other agents. */
  toOtherChat: boolean
  type: string | undefined
  /** Sent by a worker that bot started, acting for it. */
  fromWorker?: boolean
}

/** Every rule but the duplicate send, which the database checks as it stores. */
export function botRequestRefusal(check: BotRequestCheck): BotRequestRefusal | null {
  const { target } = check
  if (!check.enabled) {
    return {
      code: 'bots_disabled',
      message: '本机 Bot 已关闭，请自行处理。'
    }
  }
  if (check.senderBotId === target.id && !check.toOtherChat) {
    return check.fromWorker
      ? {
          code: 'bot_self',
          message: '那是启动你的会话，按常规向它汇报即可。'
        }
      : {
          code: 'bot_self',
          message:
            '你已经在该会话中，因此未发送任何内容。在这里处理，或用 --chat <id>（`orca bot chats` 可列出会话）或 --chat new 发给自己的其他会话。'
        }
  }
  if (target.paused) {
    return {
      code: 'bot_paused',
      message: `${target.name} 已暂停，请自行处理，或告知提问者等其用户恢复后再试。`
    }
  }
  if (!isBotRequestPurpose(check.type)) {
    return BOT_REQUEST_TYPE_REFUSAL
  }
  return check.fromWorker && check.type === 'handoff' ? BOT_REQUEST_WORKER_HANDOFF_REFUSAL : null
}
