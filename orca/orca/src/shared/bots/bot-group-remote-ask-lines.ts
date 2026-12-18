// What a group post's question to a bot on a paired computer says: a short status beside the bot's
// name, a sentence under it while no answer came, and the shortened note; desktop and phone say it here.
import type { BotGroupRemoteAsk } from './bot-group-schema'
import { botCodedText } from './bot-failure-copy'

type Translate = (key: string, fallback: string, values?: Record<string, unknown>) => string

/** A reason as a sentence, so the line under it can follow. */
function sentence(text: string): string {
  const trimmed = text.trim()
  return trimmed === '' || /[.!?…]$/.test(trimmed) ? trimmed : `${trimmed}.`
}

export function botGroupRemoteAskLines(
  ask: BotGroupRemoteAsk,
  t: Translate
): {
  /** Its answer once that computer sent one. */
  answer: string | null
  status: string
  /** The status is a problem: not sent, or delivery unknown. */
  problem: boolean
  detail: string | null
  /** Said under an answer this computer shortened. */
  shortened: string | null
} {
  const values = { bot: ask.name, computer: ask.computer }
  const error = ask.error ? botCodedText(ask.error, ask.failure, t) : ''
  const answer = ask.reply?.kind === 'answer' ? ask.reply.text : null
  const status =
    answer !== null
      ? t('bots.groups.remoteReplied', '已在 {{computer}} 回复', values)
      : ask.reply?.kind === 'notice'
        ? t('bots.groups.remoteNotice', '未在 {{computer}} 回答', values)
        : ask.state === 'failed'
          ? t('bots.groups.remoteNotSent', '未发送到 {{computer}}', values)
          : ask.state === 'unknown'
            ? t('bots.groups.remoteUnknown', '投递结果未知')
            : ask.stopped
              ? t('bots.groups.remoteStopped', '已在此处停止')
              : ask.state === 'sending'
                ? t('bots.groups.remoteSending', '正在向 {{computer}} 提问…', values)
                : t('bots.groups.remoteAsked', '已向 {{computer}} 提问', values)
  const mayAnswer = t('bots.groups.remoteMayAnswer', '仍可能在 {{computer}} 回答。', values)
  const detail =
    answer !== null || ask.reply?.kind === 'notice'
      ? null
      : ask.state === 'failed'
        ? sentence(error)
        : ask.state === 'unknown'
          ? [mayAnswer, error ? sentence(error) : ''].join(' ').trim()
          : ask.stopped
            ? mayAnswer
            : null
  return {
    answer,
    status,
    problem: answer === null && (ask.state === 'failed' || ask.state === 'unknown'),
    detail,
    shortened:
      ask.reply?.kind === 'answer' && ask.reply.truncated
        ? t('bots.groups.remoteShortened', '内容已缩短，完整回答在 {{computer}}。', values)
        : null
  }
}
