import type { CSSProperties, ReactNode } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/class-names'

const NO_DRAG_STYLE = { WebkitAppRegion: 'no-drag' } as CSSProperties

export function BotTopTabRail({
  children,
  className,
  ...rest
}: {
  children: ReactNode
  className?: string
} & React.HTMLAttributes<HTMLDivElement>): React.JSX.Element {
  return (
    <div
      data-bot-top-tab-rail=""
      className={cn(
        'flex h-full min-w-0 max-w-full items-center gap-1 px-2 py-1 select-none',
        className
      )}
      {...rest}
    >
      {children}
    </div>
  )
}

export function BotTopTabDivider({ className }: { className?: string }): React.JSX.Element {
  return <span aria-hidden className={cn('mx-1 h-3.5 w-px shrink-0 bg-border/80', className)} />
}

export function BotTopTabButton({
  active,
  opened = false,
  icon,
  label,
  trailing,
  tooltip,
  className,
  onClick,
  ...rest
}: {
  active: boolean
  opened?: boolean
  icon?: ReactNode
  label: ReactNode
  trailing?: ReactNode
  tooltip?: ReactNode
  className?: string
  onClick: () => void
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'>): React.JSX.Element {
  const button = (
    <button
      type="button"
      data-bot-top-tab=""
      data-active={active ? 'true' : 'false'}
      data-opened={opened ? 'true' : undefined}
      aria-pressed={active || opened}
      style={NO_DRAG_STYLE}
      onClick={onClick}
      className={cn(
        'group/top-tab relative inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs leading-none transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
        active
          ? 'bot-top-tab-active border-border/85 bg-background font-medium text-foreground shadow-xs'
          : opened
            ? 'border-border/75 bg-accent/80 font-medium text-foreground hover:bg-accent'
            : 'border-transparent bg-transparent font-normal text-muted-foreground hover:bg-accent/70 hover:text-foreground',
        className
      )}
      {...rest}
    >
      {icon ? <span className="flex shrink-0 items-center justify-center">{icon}</span> : null}
      <span className="min-w-0 truncate">{label}</span>
      {trailing ? <span className="flex shrink-0 items-center">{trailing}</span> : null}
    </button>
  )

  if (!tooltip) {
    return button
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={6} className="max-w-72">
        {tooltip}
      </TooltipContent>
    </Tooltip>
  )
}
