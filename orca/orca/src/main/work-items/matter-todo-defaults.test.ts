import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { MatterCollectionStore } from './matter-collection-store'
import {
  loadInitialMatterConfig,
  parseMatterCollectionConfig,
  preserveMatterProgress
} from './matter-collection-config-validation'
import { MATTER_TODO_SOURCE_ID } from '../../shared/work-items/matter-todo-source'

it('defaults new and existing accounts once, but never re-enables a disabled or removed source after restart', () => {
  const directory = mkdtempSync(join(tmpdir(), 'matter-todo-defaults-'))
  const file = join(directory, 'mail.sqlite')
  let store = new MatterCollectionStore(file)
  try {
    expect(store.config().sources).toContainEqual({
      id: MATTER_TODO_SOURCE_ID,
      kind: 'todo',
      name: '蚂蚁钉待办',
      scheduled: true,
      realtime: false
    })
    store.configure({
      ...store.config(),
      profile: 'corp:000123',
      identity: '本人',
      enabled: true,
      todoSourceDefaultsVersion: undefined,
      sources: [{ id: 'group', kind: 'group', name: '研发', scheduled: true, realtime: false }]
    })
    const migrated = loadInitialMatterConfig(store, directory)
    expect(migrated.todoSourceDefaultsVersion).toBe(1)
    expect(migrated.sources).toHaveLength(2)
    migrated.sources[0].lastSuccessAt = 1796400000000
    const disabled = parseMatterCollectionConfig({
      ...migrated,
      sources: migrated.sources.map((source) =>
        source.kind === 'todo' ? { ...source, scheduled: false } : source
      )
    })
    disabled.sources = preserveMatterProgress(disabled, migrated)
    store.configure(disabled)
    store.close()
    store = new MatterCollectionStore(file)
    const afterRestart = loadInitialMatterConfig(store, directory)
    expect(afterRestart.sources.find((source) => source.kind === 'todo')?.scheduled).toBe(false)
    expect(afterRestart.sources.find((source) => source.kind === 'todo')?.lastSuccessAt).toBe(
      1796400000000
    )
    store.configure(
      parseMatterCollectionConfig({
        ...afterRestart,
        sources: afterRestart.sources.filter((source) => source.kind !== 'todo')
      })
    )
    store.close()
    store = new MatterCollectionStore(file)
    expect(loadInitialMatterConfig(store, directory).sources.map((source) => source.id)).toEqual([
      'group'
    ])
    const fullLegacy = {
      ...migrated,
      todoSourceDefaultsVersion: undefined,
      sources: Array.from({ length: 30 }, (_, index) => ({
        id: `chat-${index}`,
        kind: 'group' as const,
        name: '研发',
        scheduled: true,
        realtime: false
      }))
    }
    store.configure(fullLegacy)
    expect(loadInitialMatterConfig(store, directory).sources).toHaveLength(31)
  } finally {
    store.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
