import { expect, it, vi } from 'vitest'
import type { NewTabAgentMenuModel } from '@/components/agent/launch-menu/new-tab-agent-menu-model'
import { observeAgentPickerAcquisition } from '@/components/agent/agent-launch-picker-acquisition'
import { agentPickerEntriesFromRows } from '../../../../../shared/agent-launch/picker/agent-launch-picker'
import { matterModelMenu } from './matter-model-menu'

// Guards task_58dd8dfae851: opening mail dispatch read every agent's catalog, 27 RPCs per reopen.
it('acquires only the selected agent catalog while keeping both launch surfaces', async () => {
  vi.useFakeTimers()
  const menu: NewTabAgentMenuModel = {
    state: 'settled',
    rows: [
      { kind: 'chat', agent: 'codex' },
      { kind: 'cli', agent: 'codex' },
      { kind: 'chat', agent: 'claude' },
      { kind: 'chat', agent: 'antigravity' }
    ],
    detection: {
      detectedIds: ['codex', 'claude'],
      isLoading: false,
      isRefreshing: false,
      refresh: async () => ['codex', 'claude'],
      detectionFailed: false,
      needsServerUpdate: false
    }
  }
  const selected = matterModelMenu(menu, 'codex')
  if (selected.state !== 'settled') {
    throw new Error('Expected settled inventory')
  }
  const entries = agentPickerEntriesFromRows(
    selected.rows,
    selected.detection.detectedIds ?? [],
    () => ({ terminal: {}, structured: {} }),
    (agent) => agent,
    'codex'
  )
  const reads: string[] = []
  const stop = observeAgentPickerAcquisition(
    'matter-selected-agent-contract',
    entries,
    {
      catalog: async (entry) => {
        reads.push(entry.agent)
        return { origin: 'probe', fetchedAt: 0, models: [] }
      },
      support: async () => undefined
    },
    { selected: () => 'codex', publish: () => {} }
  )
  try {
    await vi.runAllTimersAsync()
    expect(reads).toEqual(['codex'])
    expect(entries[0].surfaces).toEqual(['chat', 'terminal'])
  } finally {
    stop()
    vi.useRealTimers()
  }
})
