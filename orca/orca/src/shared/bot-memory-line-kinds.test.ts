import { describe, expect, it } from 'vitest'
import {
  botMemoryLineKind,
  isOwnerRuleLine,
  isProtectedBotMemoryLine
} from './bot-memory-line-kinds'

describe('Chinese memory protection', () => {
  it.each([
    ['规则（kis-console）：保留工号 000582', 'rule', 'kis-console'],
    ['偏好: 使用简体中文', 'preference', null],
    ['决策：前端使用 kis-console', 'decision', null],
    ['Rule(kis-console): retain WB00582', 'rule', 'kis-console']
  ])('keeps ownership for %s', (text, kind, scope) => {
    expect(botMemoryLineKind(text)).toEqual({ kind, scope })
    expect(isProtectedBotMemoryLine(text)).toBe(true)
  })

  it('protects standing rules in both languages without treating observations as rules', () => {
    for (const text of [
      '2026-11-26 始终保留 000582 的前导零',
      '请不要推送分支',
      '用户要求：部署前核对版本',
      'Never force push'
    ]) {
      expect(isOwnerRuleLine(text)).toBe(true)
    }
    expect(isOwnerRuleLine('CI 从未通过，PR #1 等待修复')).toBe(false)
    expect(botMemoryLineKind('事实：CI 失败').kind).toBe('fact')
    expect(isProtectedBotMemoryLine('经验：重试前先查状态')).toBe(false)
  })
})
