import { describe, expect, it } from 'vitest'
import {
  buildNewTabAgentMenuRows,
  type NewTabAgentMenuRow
} from '../agent-launch/picker/agent-launch-picker-rows'
import {
  botAgentChoices,
  botNewChatAgents,
  newBotAgent,
  readyBotDefaultAgent,
  type BotAgentMenuModel
} from './bot-agent-choices'

const settled = (
  rows: NewTabAgentMenuRow[],
  detectedIds: string[] | null = rows.map((row) => row.agent)
): BotAgentMenuModel => ({ state: 'settled', rows, detection: { detectedIds } })

describe('botNewChatAgents', () => {
  it('lists only enabled workbench agents (codex, cfuse, antigravity), the bot’s own first', () => {
    const model = settled(
      [
        { kind: 'chat', agent: 'claude' },
        { kind: 'cli', agent: 'codex', chat: true },
        { kind: 'chat', agent: 'antigravity' },
        { kind: 'chat-unavailable', agent: 'cfuse', reason: 'not-on-host' },
        // Offers to install the agent first: not one the user has.
        { kind: 'chat', agent: 'grok', setup: true }
      ],
      ['claude', 'codex', 'antigravity', 'cfuse']
    )
    expect(botNewChatAgents({ agent: 'antigravity' }, model)).toEqual([
      { agent: 'antigravity' },
      { agent: 'cfuse', unavailable: 'not-on-host' },
      { agent: 'codex' }
    ])
  })

  it('leaves out agents disabled in Agent settings', () => {
    const rows = buildNewTabAgentMenuRows({
      settings: { disabledTuiAgents: ['codex'] },
      detectedOnHost: ['antigravity', 'codex'],
      chatAgents: ['antigravity', 'codex'],
      hostChatAnswer: () => 'yes',
      chatProgram: () => 'available'
    })
    const agents = botNewChatAgents(
      { agent: 'antigravity' },
      settled(rows, ['antigravity', 'codex'])
    ).map((entry) => entry.agent)
    expect(agents).toContain('antigravity')
    expect(agents).not.toContain('codex')
  })

  it('falls back to the bot’s own workbench agent when none is enabled', () => {
    const setupOnly = settled([{ kind: 'chat', agent: 'antigravity', setup: true }], [])
    expect(botNewChatAgents({ agent: 'antigravity' }, setupOnly)).toEqual([
      { agent: 'antigravity' }
    ])
    expect(botNewChatAgents({ agent: 'antigravity' }, settled([], []))).toEqual([
      { agent: 'antigravity', unavailable: 'not-installed' }
    ])
    expect(botNewChatAgents({ agent: 'antigravity' }, settled([], null))).toEqual([
      { agent: 'antigravity', unavailable: 'check-failed' }
    ])
    expect(botNewChatAgents({ agent: 'antigravity' }, { state: 'loading' })).toEqual([
      { agent: 'antigravity' }
    ])
  })
})

describe('botAgentChoices', () => {
  it('supports codex, cfuse, and antigravity and drops install-first rows when installedOnly is set', () => {
    const setupOnly = settled(
      [
        { kind: 'chat', agent: 'grok', setup: true },
        { kind: 'chat', agent: 'antigravity', setup: true }
      ],
      []
    )
    expect(botAgentChoices(setupOnly, undefined, true)).toEqual([])
    expect(botAgentChoices(setupOnly)).toEqual(['antigravity'])
    expect(botAgentChoices({ state: 'loading' }, 'antigravity')).toEqual(['antigravity'])
    const mixed = settled([
      { kind: 'chat', agent: 'claude' },
      { kind: 'chat', agent: 'antigravity', setup: true },
      { kind: 'cli', agent: 'codex', chat: true },
      { kind: 'chat', agent: 'cfuse' }
    ])
    expect(botAgentChoices(mixed, undefined, true)).toEqual(['cfuse', 'codex'])
    expect(botAgentChoices(mixed)).toEqual(['cfuse', 'codex', 'antigravity'])
  })
})

describe('readyBotDefaultAgent', () => {
  it('keeps a ready default, not one whose chat installs it first', () => {
    const model = settled([
      { kind: 'chat', agent: 'antigravity' },
      { kind: 'chat', agent: 'codex', setup: true }
    ])
    const choices = botAgentChoices(model)
    expect(newBotAgent(choices, readyBotDefaultAgent(model, 'codex'))).toBe('codex')
    expect(newBotAgent(choices, readyBotDefaultAgent(model, 'antigravity'))).toBe('antigravity')
    const ready = settled([
      { kind: 'chat', agent: 'antigravity' },
      { kind: 'cli', agent: 'codex', chat: true }
    ])
    expect(newBotAgent(botAgentChoices(ready), readyBotDefaultAgent(ready, 'codex'))).toBe('codex')
  })
})
