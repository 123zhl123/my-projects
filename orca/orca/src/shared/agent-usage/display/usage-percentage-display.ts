export type UsagePercentageDisplay = 'used' | 'remaining'

// Why: usage meters always display remaining capacity rather than consumed percentage.
export const DEFAULT_USAGE_PERCENTAGE_DISPLAY: UsagePercentageDisplay = 'remaining'

// Why: legacy profiles persisted as 'used' are normalized to 'remaining' on load and update.
export function normalizeUsagePercentageDisplay(_value: unknown): UsagePercentageDisplay {
  return DEFAULT_USAGE_PERCENTAGE_DISPLAY
}

// Share clamp/round for bar and label; finite raw and pre-clamped inputs then display identically (#7574).
export function clampUsedPercent(usedPercent: number): number {
  if (!Number.isFinite(usedPercent)) {
    return 0
  }
  return Math.max(0, Math.min(100, Math.round(usedPercent)))
}

export function getDisplayedUsagePercentage(
  usedPercent: number,
  _display: UsagePercentageDisplay = DEFAULT_USAGE_PERCENTAGE_DISPLAY
): number {
  if (!Number.isFinite(usedPercent)) {
    // Why: invalid provider data must not be presented as 100% remaining capacity.
    return 0
  }
  const boundedUsedPercent = Math.min(100, Math.max(0, usedPercent))
  // Round used before complementing so raw and pre-rounded inputs agree: 20.5 becomes 79 remaining, not 80 (#7574).
  const roundedUsedPercent = Math.round(boundedUsedPercent)
  return 100 - roundedUsedPercent
}
