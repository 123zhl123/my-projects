import { BotGroupRemoteReplyActions } from './BotGroupRemoteReplyActions'
import { BotNameBadge } from './BotNameBadge'
import { LoaderCircle } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { useUiLanguageRevision } from '@/i18n/use-ui-language-revision'
import type { BotGroup, BotGroupRemoteAsk as RemoteAsk } from '../../../../shared/bots/bot-group'
import { botGroupRemoteAskLines } from '../../../../shared/bots/bot-group-remote-ask-lines'
import { quietBotAnswer } from '../../../../shared/bot-quiet-result'
import { NativeChatMarkdown } from '../native-chat/markdown/NativeChatMarkdown'
import { BotAvatar } from './BotAvatar'

/** A bot on another computer, asked by mail: its answer as text when it arrives, else where the
 *  question stands. No live work, tools or approvals show here; they stay on that computer. */
export function BotGroupRemoteAsk({
  ask,
  group,
  tabId
}: {
  ask: RemoteAsk
  group?: BotGroup
  tabId?: string
}): React.JSX.Element {
  const t = useTranslate()
  useUiLanguageRevision()
  const { answer, status, problem, detail, shortened } = botGroupRemoteAskLines(ask, t)
  // A bot's answer, as on the phone: a quiet result never draws its marker.
  const quiet =
    answer === null
      ? null
      : quietBotAnswer(answer, {
          botAnswer: true,
          streaming: false,
          inAutomationTurn: false,
          inActingTurn: false
        })
  return (
    <section
      data-group-remote-ask={ask.requestId}
      data-group-bot={`${ask.environmentId}:${ask.botId}`}
      className="mr-auto w-[88%] space-y-2"
    >
      <div className="flex min-w-0 items-center gap-2">
        <BotAvatar
          bot={{
            id: ask.botId,
            hostId: `runtime:${ask.environmentId}`,
            name: ask.name,
            avatar: ask.avatar,
            avatarColor: ask.avatarColor,
            avatarOutfit: ask.avatarOutfit
          }}
          className="size-6 shrink-0 rounded-md text-xs"
        />
        {/* The name gives way first: the status is short and says where the question stands. */}
        <BotNameBadge id={`runtime:${ask.environmentId}:${ask.botId}`} name={ask.name} />
        {ask.state === 'sending' && answer === null && !ask.reply && !ask.stopped ? (
          <LoaderCircle
            aria-hidden
            className="size-3 shrink-0 animate-spin text-chat-foreground-faint"
          />
        ) : null}
        <span
          // Present in every state, so a live change to a problem is announced.
          role="status"
          title={status}
          className={
            problem
              ? 'max-w-[70%] shrink-0 truncate text-xs text-chat-warning'
              : 'max-w-[70%] shrink-0 truncate text-xs text-chat-foreground-faint'
          }
        >
          {status}
        </span>
      </div>
      {detail ? <p className="text-xs text-chat-foreground-faint">{detail}</p> : null}
      {group && ask.collaboration === 'unsupported' && ask.reply?.kind !== 'answer' ? (
        <p role="status" className="text-xs text-chat-warning">
          远端需升级后才支持本轮相关文件和独立群内会话；现有消息投递保持原方式。
        </p>
      ) : null}
      {quiet?.words ? <NativeChatMarkdown content={quiet.words} variant="document" /> : null}
      {quiet?.nothingToReport ? (
        <p className="text-xs text-chat-foreground-faint">
          {t('bots.chat.nothingToReport', 'Nothing to report')}
        </p>
      ) : null}
      {group && ask.reply?.kind === 'answer' ? (
        <BotGroupRemoteReplyActions
          group={group}
          ask={ask}
          text={quiet?.words ?? ''}
          tabId={tabId}
        />
      ) : null}
      {shortened ? <p className="text-xs text-chat-foreground-faint">{shortened}</p> : null}
    </section>
  )
}
