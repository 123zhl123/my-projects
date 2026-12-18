import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { MatterCollectionStore, type CollectedMessage } from './matter-collection-store'
import { processPendingMatters } from './matter-collection-processing'
import { MatterGenerationTimeoutError } from './matter-collection-errors'
import { decodeMatterExtraction } from './matter-collection-validation'
import type {
  MatterCollectionConfig,
  MatterCollectionMode
} from '../../shared/work-items/matter-collection-types'

const profile = 'corp:000123'
const config: MatterCollectionConfig = {
  profile,
  identity: '本人',
  enabled: true,
  intervalMinutes: 30,
  startAt: 1,
  sources: [{ id: 'source', name: '群聊', kind: 'group', scheduled: true, realtime: false }]
}
const message = (key: string, index: number): CollectedMessage => ({
  key,
  profile,
  kind: 'group',
  conversationId: 'source',
  conversationName: '群聊',
  messageId: key,
  senderName: '同事',
  sentAt: 1000 + index,
  excerpt: '提醒本人注意接口变更'
})
const decisions = (messages: CollectedMessage[]) =>
  messages.map((row) => ({ content: `跟进 ${row.key}`, sourceKeys: [row.key] }))

it('splits a timed-out batch and defers its failing message durably while later messages finish', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'matter-retry-'))
  const file = join(directory, 'queue.sqlite')
  let database = new MatterCollectionStore(file)
  const rows = ['slow', 'ok1', 'ok2', 'ok3', 'ok4', 'ok5', 'ok6'].map(message)
  try {
    database.ingest(rows)
    await processPendingMatters(
      database,
      {
        extract: async (_identity, batch) => {
          if (batch.some((row) => row.key === 'slow')) {
            throw new MatterGenerationTimeoutError()
          }
          return decisions(batch)
        }
      },
      config,
      new AbortController().signal,
      () => {}
    )
    expect(
      database
        .items(profile)
        .map((item) => item.content)
        .sort()
    ).toEqual(['跟进 ok1', '跟进 ok2', '跟进 ok3', '跟进 ok4', '跟进 ok5', '跟进 ok6'])
    expect(database.pendingCount(profile)).toBe(1)
    expect(database.deferredCount(profile)).toBe(1)
    database.close()
    database = new MatterCollectionStore(file)
    expect(database.pending(profile)).toEqual([])
    const retry = database.pending(profile, 10, undefined, Date.now() + 86400000)
    expect(retry.map((row) => row.key)).toEqual(['slow'])
    database.commitExtraction(profile, retry, decisions(retry))
    expect(database.pendingCount(profile)).toBe(0)
    expect(database.deferredCount(profile)).toBe(0)
    expect(database.items(profile)).toHaveLength(7)
  } finally {
    database.close()
    rmSync(directory, { recursive: true, force: true })
  }
})

it('keeps a canceled generation unprocessed and safely summarizes it on a later run', async () => {
  const database = new MatterCollectionStore(':memory:')
  const abort = new AbortController()
  try {
    database.ingest([message('unfinished', 0)])
    await expect(
      processPendingMatters(
        database,
        {
          extract: async (_identity, batch) => {
            abort.abort()
            return decisions(batch)
          }
        },
        config,
        abort.signal,
        () => {}
      )
    ).rejects.toThrow()
    expect(database.pendingCount(profile)).toBe(1)
    expect(database.items(profile)).toEqual([])
    await processPendingMatters(
      database,
      { extract: async (_identity, batch) => decisions(batch) },
      config,
      new AbortController().signal,
      () => {}
    )
    expect(database.pendingCount(profile)).toBe(0)
    expect(database.items(profile)[0].content).toBe('跟进 unfinished')
  } finally {
    database.close()
  }
})

it('resolves compact model references without permitting missing or invented message evidence', () => {
  const response = {
    processedKeys: ['m1', 'm2'],
    items: [{ content: '注意事项', category: 'bugfix', sourceKeys: ['m2', 'm1', 'm1'] }]
  }
  expect(
    decodeMatterExtraction(JSON.stringify(response), ['opaque-000123', 'opaque-WB0012'])
  ).toEqual([
    { content: '注意事项', category: 'bugfix', sourceKeys: ['opaque-WB0012', 'opaque-000123'] }
  ])
  expect(() =>
    decodeMatterExtraction(JSON.stringify({ ...response, processedKeys: ['m1'] }), ['a', 'b'])
  ).toThrow('完整判断')
  expect(() =>
    decodeMatterExtraction(
      JSON.stringify({ ...response, items: [{ content: '伪造', sourceKeys: ['m3'] }] }),
      ['a', 'b']
    )
  ).toThrow('上下文之外')
})

it('passes default and explicit per-source collection modes to the extraction agent', async () => {
  const database = new MatterCollectionStore(':memory:')
  const observedModes: Record<string, MatterCollectionMode | undefined> = {}
  const multiConfig: MatterCollectionConfig = {
    ...config,
    sources: [
      { id: 'grp-default', name: '技术群', kind: 'group', scheduled: true, realtime: false },
      { id: 'dm-default', name: '私聊', kind: 'direct', scheduled: true, realtime: false },
      {
        id: 'grp-personal',
        name: '仅相关群',
        kind: 'group',
        scheduled: true,
        realtime: false,
        collectionMode: 'personal_only'
      }
    ]
  }
  try {
    database.ingest([
      { ...message('g1', 1), conversationId: 'grp-default', kind: 'group' },
      { ...message('d1', 2), conversationId: 'dm-default', kind: 'direct' },
      { ...message('g2', 3), conversationId: 'grp-personal', kind: 'group' }
    ])
    await processPendingMatters(
      database,
      {
        extract: async (_identity, batch, _context, _items, _signal, mode) => {
          observedModes[batch[0].conversationId] = mode
          return decisions(batch)
        }
      },
      multiConfig,
      new AbortController().signal,
      () => {}
    )
    expect(observedModes).toEqual({
      'grp-default': 'all_useful',
      'dm-default': 'personal_only',
      'grp-personal': 'personal_only'
    })
  } finally {
    database.close()
  }
})
