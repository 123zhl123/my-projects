// Whether a bot's run may use the Google accounts on its host: off for every bot until its owner turns
// it on. Then it acts as the owner like gh and orca linear: chats follow the bot's Who can ask, and
// automation runs use it for their own job (an email-triggered one included). An event's run acts for
// the automation's creator; what the event says is content, marked so on any request it sends on.
import type { Bot } from '../../shared/bot-types'
import {
  botGoogleConnectState,
  type GoogleBotConnectState
} from '../../shared/google/google-bot-connect-state'
import { getGoogleConnect } from '../google/google-connect'
import { BOT_TOKEN_ENDED, botOfToken } from './bot-of-caller'

/** Null when the bot may use Google; else the one sentence to act on. A non-bot caller is the owner. */
export function botGoogleRefusal(bot: Pick<Bot, 'name' | 'google'> | null): string | null {
  if (!bot || bot.google === true) {
    return null
  }
  return `${bot.name} 尚未启用 Google。运行 \`orca bot connectors --offer google\` 请求用户开启。`
}

/** Null when the calling run may use Google; else why not. The run is named by its bot token. */
export function readGoogleRefusal(
  runtime: Parameters<typeof botOfToken>[0],
  botToken: string | undefined,
  pairedDeviceId: string | undefined
): string | null {
  const caller = botOfToken(runtime, botToken, pairedDeviceId)
  return caller.kind === 'ended'
    ? BOT_TOKEN_ENDED
    : botGoogleRefusal(caller.kind === 'bot' ? caller.bot : null)
}

/** Owner-only changes to this host's Google setup are refused from a bot's chat and agents' CLI. */
export const GOOGLE_OWNER_ONLY =
  '只有用户能修改这台电脑上的 Google 设置，请在 Orca中向用户提出请求。'

/** This host's Google, read for one bot: only the accounts it may use. A host without Google has no app. */
export async function hostGoogleBotState(
  bot: Pick<Bot, 'google' | 'googleAccounts'>
): Promise<GoogleBotConnectState> {
  const connect = getGoogleConnect()
  const { allowed, host } = botGoogleConnectState(bot, {
    client: (await connect?.client()) ?? null,
    accounts: (await connect?.accounts()) ?? []
  })
  return { allowed, host }
}
