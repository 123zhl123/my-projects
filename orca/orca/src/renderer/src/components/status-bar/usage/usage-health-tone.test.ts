import { describe, expect, it } from 'vitest'
import { PLAIN_USAGE_BAR_CLASS, getUsageHealthTone, usageBarClass } from './usage-health-tone'

describe('usage-health-tone (low remaining triggers warning/urgent)', () => {
  it('treats high remaining (60%-100% left / 0%-40% used) as healthy green, never red', () => {
    expect(getUsageHealthTone(0)).toBe('healthy')
    expect(getUsageHealthTone(-5)).toBe('healthy')
    expect(getUsageHealthTone(38)).toBe('healthy')
    expect(getUsageHealthTone(79)).toBe('healthy')
    expect(usageBarClass(0, 'health')).toContain('emerald')
    expect(usageBarClass(0, 'health')).not.toContain('red')
    expect(usageBarClass(38, 'health')).toContain('emerald')
  })

  it('triggers yellow warning when remaining is <= 20% (used >= 80%)', () => {
    expect(getUsageHealthTone(80)).toBe('warning')
    expect(getUsageHealthTone(89)).toBe('warning')
    expect(usageBarClass(80, 'health')).toContain('yellow')
    expect(usageBarClass(89, 'health')).toContain('yellow')
  })

  it('triggers red urgent when remaining is <= 10% (used >= 90%)', () => {
    expect(getUsageHealthTone(90)).toBe('urgent')
    expect(getUsageHealthTone(95)).toBe('urgent')
    expect(getUsageHealthTone(100)).toBe('urgent')
    expect(getUsageHealthTone(120)).toBe('urgent')
    expect(usageBarClass(90, 'health')).toContain('red')
    expect(usageBarClass(95, 'health')).toContain('red')
    expect(usageBarClass(100, 'health')).toContain('red')
  })

  it('keeps plain status-bar meters neutral grey regardless of consumption', () => {
    expect(usageBarClass(0, 'plain')).toBe(PLAIN_USAGE_BAR_CLASS)
    expect(usageBarClass(95, 'plain')).toBe(PLAIN_USAGE_BAR_CLASS)
  })
})
