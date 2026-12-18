import { describe, expect, it } from 'vitest'
import { applyBotMemoryChange } from '../../shared/bot-memory-lines'
import { botFailure, botFailureEnglish } from '../../shared/bots/bot-failure-copy'
import { checkTidyUpOps, memorySnapshot } from './bot-memory-ops'
import { statusMigrationPlan } from './bot-memory-status-migration'
import { botRunFailure } from './bot-run-failure-code'

describe('Chinese memory compatibility', () => {
  it('never retires or files Chinese owner rules as task progress', () => {
    const rules =
      '- 2026-11-26 规则：PR #123 CI 失败时绝不合并，保留 WB00582、000582\n- 2026-11-26 始终在 CI 失败时等待用户，PR #124\n'
    const status = '- 2026-11-26 PR #125 等待评审\n'
    const memory = rules + status
    const plan = statusMigrationPlan(memory, '2026-11-26')!
    expect(plan.change.removed.map(({ line }) => line)).toEqual([status.trim()])
    expect(applyBotMemoryChange(memory, plan.change)).toContain(rules)
    const refs = memorySnapshot(rules)
    const checked = checkTidyUpOps(
      rules,
      refs.map(({ ref }) => ({ op: 'retire', line: ref, reason: 'done' }))
    )
    expect(checked.plan.change.removed).toEqual([])
    expect(checked.skipped).toHaveLength(2)
  })

  it('recovers the same failure code from new Chinese and saved English reports', () => {
    const failure = botFailure('lookTimedOut', { minutes: '3' })
    expect(botRunFailure(botFailureEnglish(failure))).toEqual(failure)
    expect(botRunFailure('The last look was stopped after 3 min.')).toEqual(failure)
    expect(botRunFailure('Orca stopped during the last look.')).toEqual(
      botFailure('lookInterrupted', {})
    )
  })
})
