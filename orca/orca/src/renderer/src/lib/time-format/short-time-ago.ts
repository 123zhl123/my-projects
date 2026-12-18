/** Compact "now / 5m / 3h / 2d" age label shared by agent rows and activity threads. */
export function formatShortTimeAgo(ts: number, now = Date.now()): string {
  const delta = now - ts
  if (delta < 60_000) {
    return translate('common.time.justNow', 'now')
  }
  const minutes = Math.floor(delta / 60_000)
  if (minutes < 60) {
    return formatUiNarrowDuration(minutes, 'minute')
  }
  const hours = Math.floor(minutes / 60)
  if (hours < 24) {
    return formatUiNarrowDuration(hours, 'hour')
  }
  return formatUiNarrowDuration(Math.floor(hours / 24), 'day')
}
import { translate } from '@/i18n/i18n'
import { formatUiNarrowDuration } from '@/i18n/relative-time-format'
