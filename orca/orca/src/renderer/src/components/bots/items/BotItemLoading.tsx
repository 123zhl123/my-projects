import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'

const BAR = 'block max-w-full rounded bg-muted-foreground/15'

export function BotItemLoading(): React.JSX.Element {
  const t = useTranslate()
  return (
    <div aria-busy="true" className="min-h-0 flex-1 overflow-hidden">
      <div aria-hidden="true" className="flex min-h-full flex-col">
        <div className="flex shrink-0 flex-col gap-2 border-b border-border/55 px-3.5 pt-2.5 pb-2.5">
          <div className="flex flex-col gap-1.5">
            <div className="flex h-[22px] items-center">
              <span className={cn(BAR, 'h-3.5 w-3/4 max-w-[365px]')} />
            </div>
            <div className="flex h-6 items-center justify-between gap-2">
              <span className={cn(BAR, 'h-5 w-20 rounded-md')} />
              <span className={cn(BAR, 'h-2.5 w-12')} />
            </div>
          </div>
        </div>
        <div className="flex flex-1 flex-col gap-3 px-3.5 pt-3 pb-2">
          <div className="flex flex-col gap-2 rounded-lg border border-border/60 bg-background/65 p-3">
            <div className="text-[11px] font-semibold text-muted-foreground">
              {t('bots.items.field.doneMeans', 'Done means')}
            </div>
            <div className="min-w-0">
              <div className="flex h-[18px] items-center">
                <span className={cn(BAR, 'h-2.5 w-full max-w-[420px]')} />
              </div>
              <div className="flex h-[18px] items-center">
                <span className={cn(BAR, 'h-2.5 w-[62%] max-w-[270px]')} />
              </div>
            </div>
          </div>
          <div className="border-t border-border/55 pt-3">
            <div className="mb-2 text-xs font-semibold text-foreground/80">
              {t('bots.items.view.activity', 'Activity')}
            </div>
            <div className="flex h-[18px] items-center">
              <span className={cn(BAR, 'h-2.5 w-[55%] max-w-[245px]')} />
            </div>
            <div className="flex h-[18px] items-center">
              <span className={cn(BAR, 'h-2.5 w-[36%] max-w-[150px]')} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
