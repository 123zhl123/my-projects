// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ProviderRateLimits } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { setRendererUiLanguage } from '@/i18n/i18n'
import * as usageSections from '../composition/status-bar-usage-sections'
import { ProviderPanel } from './provider-usage-panel'
import { ProviderSegment } from './StatusBarProviderSegment'
import { UsageDisplayToggle } from './usage-meter'
import { UsageOverflowChip } from './usage-overflow-chip'
import { UsageUnitLabel } from './usage-unit-label'

vi.mock('../composition/status-bar-usage-sections', async (importOriginal) => {
  const actual = await importOriginal<typeof usageSections>()
  return { ...actual, getStatusBarUsageSections: vi.fn(actual.getStatusBarUsageSections) }
})

const FABLE: ProviderRateLimits = {
  provider: 'claude',
  status: 'ok',
  session: null,
  weekly: null,
  fableWeekly: { usedPercent: 96, windowMinutes: 10_080, resetsAt: null, resetDescription: null },
  updatedAt: 1,
  error: null
}

beforeEach(() => vi.mocked(usageSections.getStatusBarUsageSections).mockClear())
afterEach(async () => {
  await setRendererUiLanguage('en')
  cleanup()
})

function chipTitle(container: HTMLElement): string | null {
  return container.firstElementChild?.getAttribute('title') ?? null
}

it('titles a compact chip with remaining percentage from the sections it already derived', () => {
  const { container } = render(
    <ProviderSegment p={FABLE} mode="compact" display="remaining" hostLabel="build-box" />
  )
  expect(chipTitle(container)).toBe('Claude Fable 4% left\nbuild-box')
  expect(usageSections.getStatusBarUsageSections).toHaveBeenCalledTimes(1)
})

it('builds no tooltip for an off-layout measuring chip', () => {
  const { container } = render(
    <ProviderSegment p={FABLE} mode="compact" display="remaining" measuring countdownActive={false} />
  )
  expect(chipTitle(container)).toBeNull()
  expect(usageSections.getStatusBarUsageSections).toHaveBeenCalledTimes(1)
})

it('keeps naming hidden providers with remaining percentage in the overflow chip tooltip', () => {
  const { container } = render(
    <UsageOverflowChip hidden={[FABLE]} providerCount={2} display="remaining" />
  )
  expect(chipTitle(container)).toBe('Also: Claude Fable 4% left')
})

it('renders UsageUnitLabel as remaining in Chinese and English and never as used', async () => {
  await setRendererUiLanguage('zh')
  const { unmount } = render(<UsageUnitLabel display="used" />)
  expect(screen.getByText('剩余')).toBeTruthy()
  expect(screen.queryByText('已用')).toBeNull()
  unmount()

  await setRendererUiLanguage('en')
  render(<UsageUnitLabel display="used" compact />)
  expect(screen.getByText('Remaining')).toBeTruthy()
  expect(screen.queryByText('Used')).toBeNull()
})

it('renders remaining percentages and bar widths for healthy, low-remaining, and invalid readings', () => {
  const codexFull: ProviderRateLimits = {
    provider: 'codex',
    status: 'ok',
    session: { usedPercent: 0, windowMinutes: 300, resetsAt: null, resetDescription: null },
    weekly: null,
    updatedAt: 1,
    error: null
  }
  const { container: fullContainer } = render(
    <ProviderSegment p={codexFull} mode="verbose" display="remaining" />
  )
  expect(fullContainer.textContent).toContain('100%')
  const fullFill = fullContainer.querySelector<HTMLElement>('[data-usage-bar] > span')
  expect(fullFill?.style.width).toBe('100%')

  const antigravity: ProviderRateLimits = {
    provider: 'antigravity',
    status: 'ok',
    session: null,
    weekly: null,
    buckets: [
      {
        name: 'Gemini 5h',
        group: 'Gemini',
        usedPercent: 38,
        windowMinutes: 300,
        resetsAt: null,
        resetDescription: null
      },
      {
        name: 'Gemini Weekly',
        group: 'Gemini',
        usedPercent: 39,
        windowMinutes: 10_080,
        resetsAt: null,
        resetDescription: null
      }
    ],
    updatedAt: 1,
    error: null
  }
  const { container: agyContainer } = render(
    <ProviderSegment p={antigravity} mode="verbose" display="remaining" />
  )
  expect(agyContainer.textContent).toContain('62%')
  expect(agyContainer.textContent).toContain('61%')
  const agyFill = agyContainer.querySelector<HTMLElement>('[data-usage-bar] > span')
  expect(agyFill?.style.width).toBe('61%')

  const invalidReading: ProviderRateLimits = {
    provider: 'codex',
    status: 'ok',
    session: { usedPercent: Number.NaN, windowMinutes: 300, resetsAt: null, resetDescription: null },
    weekly: null,
    updatedAt: 1,
    error: null
  }
  const { container: invalidContainer } = render(
    <ProviderSegment p={invalidReading} mode="verbose" display="remaining" />
  )
  expect(invalidContainer.textContent).toContain('0%')
  const invalidFill = invalidContainer.querySelector<HTMLElement>('[data-usage-bar] > span')
  expect(invalidFill?.style.width).toBe('0%')
})

it('colors ProviderPanel bars by remaining health (green high remaining, yellow <=20%, red <=10%)', () => {
  const provider: ProviderRateLimits = {
    provider: 'claude',
    status: 'ok',
    session: { usedPercent: 0, windowMinutes: 300, resetsAt: null, resetDescription: null },
    weekly: { usedPercent: 80, windowMinutes: 10_080, resetsAt: null, resetDescription: null },
    fableWeekly: { usedPercent: 95, windowMinutes: 10_080, resetsAt: null, resetDescription: null },
    updatedAt: 1,
    error: null
  }
  const { container } = render(<ProviderPanel p={provider} />)
  const fills = [...container.querySelectorAll<HTMLElement>('[data-usage-bar] > span')]
  expect(fills).toHaveLength(3)
  expect(fills[0].style.width).toBe('100%')
  expect(fills[0].className).toContain('emerald')
  expect(fills[1].style.width).toBe('20%')
  expect(fills[1].className).toContain('yellow')
  expect(fills[2].style.width).toBe('5%')
  expect(fills[2].className).toContain('red')
})

it('renders UsageDisplayToggle as a static remaining label without a mode-switch button', async () => {
  await setRendererUiLanguage('zh')
  render(<UsageDisplayToggle />)
  expect(screen.getByText('剩余')).toBeTruthy()
  expect(screen.queryByRole('button')).toBeNull()
})
