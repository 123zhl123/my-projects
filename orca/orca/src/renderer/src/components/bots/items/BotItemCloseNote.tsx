import { CircleCheck, CircleSlash } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { BotItem } from '../../../../../shared/bots/bot-items'

/** A done or canceled item's closing note, styled as a calm callout card. */
export function BotItemCloseNote({ item }: { item: BotItem }): React.JSX.Element | null {
  const t = useTranslate()
  if (!item.closeNote) {
    return null
  }
  const canceled = item.status === 'canceled'
  const Icon = canceled ? CircleSlash : CircleCheck
  return (
    <div
      className={cn(
        'flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed [overflow-wrap:anywhere]',
        canceled
          ? 'border-border/65 bg-muted/45 text-muted-foreground'
          : 'border-status-success/25 bg-status-success/[0.06] text-foreground'
      )}
    >
      <Icon
        className={cn(
          'mt-0.5 size-3.5 shrink-0',
          canceled ? 'text-muted-foreground' : 'text-status-success'
        )}
        aria-hidden
      />
      <p className="min-w-0 flex-1">
        <span
          className={cn(
            'mr-1 font-medium',
            canceled ? 'text-muted-foreground' : 'text-status-success'
          )}
        >
          {canceled
            ? t('bots.items.view.canceledNote', 'Canceled:')
            : t('bots.items.view.doneNote', 'Done:')}
        </span>
        <span className="text-foreground">{item.closeNote}</span>
      </p>
    </div>
  )
}
