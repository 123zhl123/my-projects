import { describe, expect, it } from 'vitest'
import { selectWorkbenchMacosKeychain } from './macos-keychain-policy'

describe('macOS workbench keychain security boundary', () => {
  const local = 'Identifier=local.codex.expression-client\nTeamIdentifier=not set\n'

  it('selects the fixed key only for a verified local bundle without an Apple team', () => {
    expect(selectWorkbenchMacosKeychain(undefined, local)).toBe('mock')
    for (const signature of [
      '',
      local.replace('not set', 'APPLE12345'),
      local.replace('local.codex.expression-client', 'com.stablyai.orca'),
      local.replace('TeamIdentifier=not set\n', ''),
      local.replace('not set', '')
    ]) {
      expect(selectWorkbenchMacosKeychain('auto', signature)).toBe('system')
    }
  })

  it('honors an explicit backend and rejects typos instead of silently weakening protection', () => {
    expect(selectWorkbenchMacosKeychain('system', local)).toBe('system')
    expect(selectWorkbenchMacosKeychain('mock', '')).toBe('mock')
    expect(() => selectWorkbenchMacosKeychain('moc', local)).toThrow(
      'CODEX_WORKBENCH_KEYCHAIN must be auto, mock, or system'
    )
  })
})
