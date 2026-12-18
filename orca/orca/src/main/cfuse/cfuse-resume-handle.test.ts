import { expect, it } from 'vitest'
import {
  claudeProviderHandle,
  encodePersistedAgentSessionProviderHandle,
  decodePersistedAgentSessionProviderHandle,
  agentSessionProviderHandleBelongsTo
} from '../../shared/agent-session/lifecycle/provider-handles/agent-session-provider-handle-encoding'

it('keeps CFuse resume identities separate from stock Claude across persistence', () => {
  const handle = claudeProviderHandle('cfuse-session-000123', 'leaf-WB001', 'cfuse')
  const restored = decodePersistedAgentSessionProviderHandle(
    encodePersistedAgentSessionProviderHandle(handle)
  )
  expect(restored).toEqual({
    transport: 'claude-sdk',
    agent: 'cfuse',
    nativeId: 'cfuse-session-000123',
    resumeCursor: 'leaf-WB001'
  })
  expect(agentSessionProviderHandleBelongsTo(restored!, 'cfuse')).toBe(true)
  expect(agentSessionProviderHandleBelongsTo(restored!, 'claude')).toBe(false)
  const legacy = claudeProviderHandle('claude-session', null)
  expect(
    decodePersistedAgentSessionProviderHandle(encodePersistedAgentSessionProviderHandle(legacy))
  ).toEqual(legacy)
})
