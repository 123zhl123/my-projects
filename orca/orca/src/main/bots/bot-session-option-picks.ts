// Model and option picks made inside a bot conversation stay temporary on that session and never
// overwrite the bot's saved default launch config or the owner's global native-chat defaults.
import type { NativeChatSessionOptionSettingsMutation } from '../../shared/native-chat/input/native-chat-session-options'
import type { BotController } from './bot-controller'
import { botOfSession } from './bot-session-tabs'

type SessionLookup = Parameters<typeof botOfSession>[2]

/**
 * Intercepts option picks made in any of a bot's conversations (private chats, group member
 * sessions, look-around, automation runs) so they apply only to that session and never mutate
 * `bot.launch` or the owner's global chat defaults. Returns true when the picks belonged to a bot;
 * false leaves them to the owner's chat defaults.
 */
export async function keepSessionPicksOnBot(
  bots: Pick<BotController, 'enabled' | 'list' | 'update'>,
  mutation: NativeChatSessionOptionSettingsMutation,
  host?: SessionLookup
): Promise<boolean> {
  if (mutation.type !== 'apply-picks' || !mutation.sessionId || !bots.enabled()) {
    return false
  }
  return botOfSession(bots, mutation.sessionId, host) !== null
}
