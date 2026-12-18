// Owner notices (a banner here and a phone push) in this host's UI language, as its other
// notifications are; a headless host sends the English.
import { englishTranslate } from '../../shared/i18n/english-translate'
import { getRuntimeDesktopSurface } from '../runtime/construction/runtime-desktop-surface'

export const BOT_OWNER_NOTICE_COPY = {
  couldNotFinish: '{{bot}} 未能完成',
  turnEnded: '“{{automation}}”在完成前就结束了。',
  folderMissing: '机器人的文件夹不见了，因此“{{automation}}”无法启动。',
  sessionRefused: '“{{automation}}”无法启动。',
  askedYou: '{{bot}} 向你提问',
  accessAsked: '{{person}} 请求使用 {{bot}}',
  webhookNeedsLook: '{{bot}} 的 Webhook 需要查看',
  webhookRefusals:
    '“{{automation}}”在过去 10 分钟内拒绝了 {{refused}} 次调用。如果这些调用不在预期内，请暂停它。',
  webhookHourlyCap:
    '“{{automation}}”已达到每小时 {{limit}} 次运行的上限，其余调用会排队等待。要停止它们，请暂停它。'
} as const

export type BotOwnerNoticeCode = keyof typeof BOT_OWNER_NOTICE_COPY

export function botOwnerNoticeText(
  code: BotOwnerNoticeCode,
  values: Record<string, string | number>
): string {
  const english = BOT_OWNER_NOTICE_COPY[code]
  const translate = getRuntimeDesktopSurface().translateNotification
  return translate
    ? translate(`bots.notices.${code}`, english, values)
    : englishTranslate(code, english, values)
}
