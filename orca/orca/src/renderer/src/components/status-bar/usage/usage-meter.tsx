import React from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  DEFAULT_USAGE_PERCENTAGE_DISPLAY,
  getDisplayedUsagePercentage,
  type UsagePercentageDisplay
} from '../../../../../shared/agent-usage/display/usage-percentage-display'
import { formatBareUsagePercentage } from './usage-percentage-label'
import { usageBarClass, type UsageBarTone } from './usage-health-tone'

/**
 * Track stays neutral; the fill is the displayed remaining %. Only a provider's details card
 * passes tone="health" to color the fill by consumption; everywhere else it stays grey.
 */
export function UsageBar({
  usedPercent,
  display,
  tone = 'plain',
  className,
  trackClassName = 'bg-muted'
}: {
  usedPercent: number
  display: UsagePercentageDisplay
  tone?: UsageBarTone
  className?: string
  trackClassName?: string
}): React.JSX.Element {
  return (
    <span
      data-usage-bar
      className={cn('block overflow-hidden rounded-full', trackClassName, className)}
    >
      <span
        className={`block h-full rounded-full transition-all duration-300 ${usageBarClass(usedPercent, tone)}`}
        style={{ width: `${getDisplayedUsagePercentage(usedPercent, display)}%` }}
      />
    </span>
  )
}

/** Bare "86%" in the surrounding text color; the Left column header names what it counts. */
export function UsageValue({
  usedPercent,
  display,
  className
}: {
  usedPercent: number
  display: UsagePercentageDisplay
  className?: string
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <span className={cn('tabular-nums', className)}>
      {formatBareUsagePercentage(usedPercent, display, t)}
    </span>
  )
}

export function useUsageDisplayLabel(
  _display: UsagePercentageDisplay = DEFAULT_USAGE_PERCENTAGE_DISPLAY
): string {
  const t = useTranslate()
  return t('auto.components.status.bar.AccountSwitchList.left', 'Left')
}

/** Static "Left" / "剩余" column header naming that usage percentages always show remaining capacity. */
export function UsageDisplayToggle({
  asMenuItem: _asMenuItem = false
}: {
  asMenuItem?: boolean
}): React.JSX.Element {
  const label = useUsageDisplayLabel(DEFAULT_USAGE_PERCENTAGE_DISPLAY)
  return (
    <span
      data-usage-display-label={DEFAULT_USAGE_PERCENTAGE_DISPLAY}
      className="shrink-0 text-[11px] font-medium text-muted-foreground"
    >
      {label}
    </span>
  )
}
