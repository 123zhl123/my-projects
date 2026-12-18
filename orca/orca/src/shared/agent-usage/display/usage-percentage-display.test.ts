import { describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_USAGE_PERCENTAGE_DISPLAY,
  clampUsedPercent,
  getDisplayedUsagePercentage,
  normalizeUsagePercentageDisplay
} from './usage-percentage-display'
import {
  resolveUsagePercentageDisplayChangeNoticeDismissed,
  shouldShowUsagePercentageDisplayChangeNotice
} from '../../status-bar/usage-percentage-display-change-notice'
import { normalizeLoadedUiState } from '../../../main/persistence/loading-store/profile-loading/normalize-loaded-ui-state'
import { getDefaultPersistedState } from '../../orca-profiles/constants'

describe('usage-percentage-display (remaining-only)', () => {
  it('defaults to remaining and migrates legacy used/invalid values to remaining', () => {
    expect(DEFAULT_USAGE_PERCENTAGE_DISPLAY).toBe('remaining')
    expect(normalizeUsagePercentageDisplay('used')).toBe('remaining')
    expect(normalizeUsagePercentageDisplay('remaining')).toBe('remaining')
    expect(normalizeUsagePercentageDisplay(undefined)).toBe('remaining')
    expect(normalizeUsagePercentageDisplay(null)).toBe('remaining')
    expect(normalizeUsagePercentageDisplay('invalid')).toBe('remaining')
  })

  it('converts usedPercent to clamped remaining percent across boundaries and invalid inputs', () => {
    expect(getDisplayedUsagePercentage(0, 'remaining')).toBe(100)
    expect(getDisplayedUsagePercentage(38, 'remaining')).toBe(62)
    expect(getDisplayedUsagePercentage(100, 'remaining')).toBe(0)
    expect(getDisplayedUsagePercentage(120, 'remaining')).toBe(0)
    expect(getDisplayedUsagePercentage(-5, 'remaining')).toBe(100)
    expect(getDisplayedUsagePercentage(20.5, 'remaining')).toBe(79)
    expect(getDisplayedUsagePercentage(20.4, 'remaining')).toBe(80)
    // Legacy callers passing 'used' still render remaining percentage.
    expect(getDisplayedUsagePercentage(38, 'used')).toBe(62)
    expect(getDisplayedUsagePercentage(0, 'used')).toBe(100)
    // Invalid readings must not masquerade as 100% remaining capacity.
    expect(getDisplayedUsagePercentage(Number.NaN, 'remaining')).toBe(0)
    expect(getDisplayedUsagePercentage(Number.POSITIVE_INFINITY, 'remaining')).toBe(0)
    expect(getDisplayedUsagePercentage(Number.NEGATIVE_INFINITY, 'remaining')).toBe(0)
    expect(getDisplayedUsagePercentage(null as unknown as number, 'remaining')).toBe(0)
    expect(getDisplayedUsagePercentage(undefined as unknown as number, 'remaining')).toBe(0)
  })

  it('clamps usedPercent safely for non-finite and out-of-range inputs', () => {
    expect(clampUsedPercent(0)).toBe(0)
    expect(clampUsedPercent(100)).toBe(100)
    expect(clampUsedPercent(120)).toBe(100)
    expect(clampUsedPercent(-5)).toBe(0)
    expect(clampUsedPercent(Number.NaN)).toBe(0)
    expect(clampUsedPercent(null as unknown as number)).toBe(0)
    expect(clampUsedPercent(undefined as unknown as number)).toBe(0)
  })

  it('suppresses the obsolete used-mode change notice', () => {
    expect(
      resolveUsagePercentageDisplayChangeNoticeDismissed({
        rawDismissed: false,
        rawUsagePercentageDisplay: 'used',
        isExistingProfile: true
      })
    ).toBe(true)
    expect(
      shouldShowUsagePercentageDisplayChangeNotice({
        persistedUIReady: true,
        usagePercentageDisplayChangeNoticeDismissed: false,
        statusBarVisible: true,
        hasVisibleUsageMeters: true,
        activeModal: 'none'
      })
    ).toBe(false)
  })

  it('migrates legacy persisted usagePercentageDisplay="used" on profile load', () => {
    const defaults = getDefaultPersistedState('/tmp/orca')
    const parsed = {
      ...defaults,
      ui: {
        ...defaults.ui,
        usagePercentageDisplay: 'used' as const,
        usagePercentageDisplayChangeNoticeDismissed: false
      }
    }
    const markNeedsSave = vi.fn()
    const normalized = normalizeLoadedUiState(
      parsed,
      defaults,
      defaults.onboarding,
      false,
      false,
      markNeedsSave
    )
    expect(normalized.usagePercentageDisplay).toBe('remaining')
    expect(normalized.usagePercentageDisplayChangeNoticeDismissed).toBe(true)
    expect(markNeedsSave).toHaveBeenCalled()
  })
})
