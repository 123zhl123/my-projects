// The Items tab's all-clear bar: a calm, structured status card at the list's top.
import { CheckCircle2 } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import type { Bot } from '../../../../../shared/bot-types'

export function BotItemsAllClear(): React.JSX.Element {
  const t = useTranslate()
  return (
    <div
      role="status"
      className="flex min-w-0 items-center gap-2 rounded-lg border border-border/55 bg-background/60 px-3 py-2 text-xs leading-5 text-muted-foreground dark:bg-foreground/[0.025]"
    >
      <CheckCircle2 className="size-3.5 shrink-0 text-status-success/80" aria-hidden />
      <span className="min-w-0 break-words">
        {t('bots.items.empty.allClear', 'Nothing needs you')}
      </span>
    </div>
  )
}

export function renderBotGroupItemsAllClear(members: readonly Bot[]): React.JSX.Element | null {
  return members.every((bot) => bot.paused) ? null : <BotItemsAllClear />
}
