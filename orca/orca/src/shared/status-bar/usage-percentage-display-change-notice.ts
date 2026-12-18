/** Usage percentages always display remaining capacity, so the legacy "now shows % used" notice stays dismissed. */
export function resolveUsagePercentageDisplayChangeNoticeDismissed(_args: {
  rawDismissed: unknown
  rawUsagePercentageDisplay: unknown
  isExistingProfile: boolean
}): boolean {
  return true
}

export function shouldShowUsagePercentageDisplayChangeNotice(_args: {
  persistedUIReady: boolean
  usagePercentageDisplayChangeNoticeDismissed: boolean
  statusBarVisible: boolean
  hasVisibleUsageMeters: boolean
  activeModal: string
}): boolean {
  return false
}
