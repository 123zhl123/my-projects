import type { BotChatTranslate, BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'
import { HOME_CHAT_TITLE } from '../../../../shared/bots/bot-chat-tree-model'

/** Display title for a bot chat row: translates the default Home Chat title while preserving custom renames. */
export function botChatDisplayTitle(
  t: BotChatTranslate,
  chat: Pick<BotChatTreeChat, 'origin' | 'closed' | 'title'>
): string {
  if (chat.origin === 'home' && (!chat.title || chat.title === HOME_CHAT_TITLE)) {
    return t('bots.chats.home', 'Home Chat')
  }
  return chat.title || t('bots.chats.untitled', 'New chat')
}
