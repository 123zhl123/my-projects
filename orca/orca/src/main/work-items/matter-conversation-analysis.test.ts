import { expect, it } from 'vitest'
import { MatterCollectionStore, type CollectedMessage } from './matter-collection-store'
import { processPendingMatters } from './matter-collection-processing'
import { decodeMatterExtraction } from './matter-collection-validation'
import { planConversationAnalysisUpgrade } from './matter-conversation-upgrade'
import { expandMatterReferences } from './matter-message-references'
import type { MatterCollectionConfig } from '../../shared/work-items/matter-collection-types'

const profile = 'corp:000123'
const config: MatterCollectionConfig = {
  profile,
  identity: '本人',
  enabled: true,
  intervalMinutes: 30,
  startAt: 1,
  sources: ['a', 'b'].map((id) => ({
    id,
    name: id,
    kind: 'group',
    scheduled: true,
    realtime: false
  }))
}
function message(
  key: string,
  conversationId: string,
  sentAt: number,
  quotedMessageId?: string
): CollectedMessage {
  return {
    key,
    profile,
    conversationId,
    conversationName: conversationId,
    kind: 'group',
    messageId: key,
    senderName: '同事',
    sentAt,
    excerpt: `原文 ${key}`,
    ...(quotedMessageId ? { quotedMessageId } : {})
  }
}

it('processes conversation windows and consolidates their sources across more than fifty interleaved messages', async () => {
  const database = new MatterCollectionStore(':memory:')
  try {
    const a = Array.from({ length: 52 }, (_, index) => message(`a-${index}`, 'a', index * 2 + 1000))
    const b = Array.from({ length: 110 }, (_, index) =>
      message(`b-${index}`, 'b', index * 2 + 1001)
    )
    database.ingest([...a, ...b])
    await processPendingMatters(
      database,
      {
        extract: async (_identity, batch, context, items) => {
          const id = batch[0].conversationId
          if (
            batch.length > 50 ||
            batch.some((row) => row.conversationId !== id) ||
            context.some((row) => row.conversationId !== id)
          ) {
            throw new Error('混拼会话')
          }
          if (items.some((item) => item.status !== 'pending' || item.deletedAt)) {
            throw new Error('混入已确认事项')
          }
          const existing = items.find((item) => item.content === `完整事项 ${id}`)
          return [
            {
              content: `完整事项 ${id}`,
              sourceKeys: batch.map((row) => row.key),
              ...(existing ? { existingId: existing.id, expectedRevision: existing.revision } : {})
            }
          ]
        }
      },
      config,
      new AbortController().signal,
      () => {}
    )
    const items = database.items(profile)
    expect(items).toHaveLength(2)
    expect(items.find((item) => item.content === '完整事项 a')!.sources).toHaveLength(52)
    expect(items.find((item) => item.content === '完整事项 b')!.sources).toHaveLength(110)
    expect(database.pendingCount(profile)).toBe(0)
    expect(database.context(profile, 'a', 99999, 20).map((row) => row.key)).toEqual(
      a.slice(-20).map((row) => row.key)
    )
  } finally {
    database.close()
  }
})

it('updates a pending narrative and retains the first error through a quote chain beyond twenty messages', () => {
  const database = new MatterCollectionStore(':memory:')
  try {
    const original = {
      ...message('first-error', 'a', 1000),
      excerpt: '会话报错 CONNECT_FAILED，无法停止'
    }
    const middle = {
      ...message('reply', 'a', 2000, original.messageId),
      excerpt: '沙箱已经过期，继续排查'
    }
    const newest = {
      ...message('root-cause', 'a', 9000, middle.messageId),
      excerpt: '排查到 askUserQuestion 一直未获回复，导致沙箱过期'
    }
    database.ingest([
      original,
      middle,
      ...Array.from({ length: 25 }, (_, i) => message(`unrelated-${i}`, 'a', 3000 + i)),
      newest
    ])
    database.commitExtraction(
      profile,
      [middle],
      [{ content: '排查会话异常', sourceKeys: [middle.key] }]
    )
    const pending = database.items(profile)[0]
    const body =
      '排查会话异常。\n背景：用户反馈会话报错且无法停止。\n排查：等待 askUserQuestion 回复期间沙箱过期，需调整等待与恢复逻辑。'
    database.commitExtraction(
      profile,
      [newest],
      [
        {
          content: body,
          sourceKeys: [newest.key],
          existingId: pending.id,
          expectedRevision: pending.revision
        }
      ]
    )
    const updated = database.item(profile, pending.id)
    expect(updated.content).toBe(body)
    expect(updated.sources.map((row) => row.messageId)).toEqual([
      'first-error',
      'reply',
      'root-cause'
    ])
    expect(updated.sources[0].excerpt).toBe(original.excerpt)
    expect(
      database.context(profile, 'a', 9000, 20, [newest.key]).some((row) => row.key === original.key)
    ).toBe(false)
  } finally {
    database.close()
  }
})

it('atomically merges pending fragments and fences a concurrent confirmation or manual revision', () => {
  const database = new MatterCollectionStore(':memory:')
  try {
    const first = message('pre', 'a', 1000),
      second = message('prod', 'a', 2000),
      next = message('decision', 'a', 3000)
    database.ingest([first, second, next])
    database.commitExtraction(
      profile,
      [first, second],
      [
        { content: '先开预发', sourceKeys: [first.key] },
        { content: '改走生产', sourceKeys: [second.key] }
      ]
    )
    const anchor = database.items(profile).find((item) => item.content === '先开预发')!
    const other = database.items(profile).find((item) => item.id !== anchor.id)!
    const body =
      '调整定时任务的环境调度：记录预发验证过程，并按最新决定配置生产调度，避免两个环境同时执行。'
    const decision = {
      content: body,
      sourceKeys: [next.key],
      existingId: anchor.id,
      expectedRevision: anchor.revision,
      mergeIds: [other.id],
      mergeRevisions: { [other.id]: other.revision }
    }
    database.commitExtraction(profile, [next], [decision])
    expect(database.item(profile, anchor.id).content).toBe(body)
    expect(database.item(profile, anchor.id).sources).toHaveLength(3)
    expect(database.item(profile, other.id).mergedInto).toBe(anchor.id)
    const current = database.item(profile, anchor.id)
    const later = message('later', 'a', 4000)
    database.ingest([later])
    const manual = database.update(profile, {
      id: current.id,
      revision: current.revision,
      content: '用户手动补充的完整事项'
    })
    expect(() =>
      database.commitExtraction(
        profile,
        [later],
        [
          {
            content: '旧生成覆盖',
            sourceKeys: [later.key],
            existingId: current.id,
            expectedRevision: current.revision
          }
        ]
      )
    ).toThrow('已更新')
    expect(database.item(profile, current.id).content).toBe(manual.content)
    expect(database.pendingCount(profile)).toBe(1)
    database.update(profile, { id: current.id, revision: manual.revision, status: 'confirmed' })
    const confirmed = database.item(profile, current.id)
    expect(() =>
      database.commitExtraction(
        profile,
        [next],
        [{ ...decision, expectedRevision: current.revision }]
      )
    ).toThrow('已确认')
    expect(database.item(profile, current.id)).toEqual(confirmed)
    expect(() =>
      decodeMatterExtraction(
        JSON.stringify({
          processedKeys: ['m1'],
          items: [{ content: '覆盖确认项', sourceKeys: ['m1'], existingId: current.id }]
        }),
        [next.key],
        [],
        [confirmed]
      )
    ).toThrow('待确认')
  } finally {
    database.close()
  }
})

it('completes legacy confirmed provenance without sending its body through model rewriting', () => {
  const first = message('original-log', 'a', 1000),
    reply = message('explanation', 'a', 2000, first.messageId)
  const confirmed = {
    id: 'confirmed',
    content: '用户确认过的说明，必须原样保留',
    status: 'confirmed' as const,
    revision: 4,
    sources: [reply],
    createdAt: 1,
    updatedAt: 2
  }
  const rows = [first, reply, message('other-topic', 'b', 3000)]
  const plan = planConversationAnalysisUpgrade(profile, ['a', 'b'], rows, [confirmed], (seeds) =>
    expandMatterReferences(seeds, (message, id) =>
      rows.find((row) => row.conversationId === message.conversationId && row.messageId === id)
    )
  )
  expect(plan.completed[0].content).toBe(confirmed.content)
  expect(plan.completed[0].status).toBe('confirmed')
  expect(plan.completed[0].sources.map((source) => source.messageId)).toEqual([
    'original-log',
    'explanation'
  ])
  expect(plan.requeueKeys).toEqual(['other-topic'])
})

it('retains an original message supplied only inside a platform quoted reply', () => {
  const database = new MatterCollectionStore(':memory:')
  try {
    const tail = {
      ...message('tail', 'a', Date.parse('2026-11-30T11:01:00+08:00')),
      excerpt: `后续排错信息\n引用消息：${JSON.stringify({ openMessageId: 'not-locally-cached', openConversationId: 'a', sender: '陈剑峰', createTime: '2026-11-30 11:00:00', content: '最初的错误日志 CONNECT_FAILED' })}`
    }
    database.ingest([tail])
    database.commitExtraction(
      profile,
      [tail],
      [{ content: '完整排错事项', sourceKeys: [tail.key] }]
    )
    expect(database.items(profile)[0].sources.map((source) => source.messageId)).toEqual([
      'not-locally-cached',
      'tail'
    ])
    expect(database.items(profile)[0].sources[0].excerpt).toBe('最初的错误日志 CONNECT_FAILED')
  } finally {
    database.close()
  }
})

it('requeues legacy history once while leaving confirmed quote threads untouched', () => {
  const database = new MatterCollectionStore(':memory:')
  try {
    const root = message('root', 'a', 1000),
      reply = message('reply', 'a', 2000, 'root'),
      pending = message('todo', 'b', 3000)
    database.ingest([root, reply, pending])
    database.commitExtraction(
      profile,
      [root, reply, pending],
      [
        { content: '已确认事情', sourceKeys: [reply.key] },
        { content: '旧待确认', sourceKeys: [pending.key] }
      ]
    )
    const item = database.items(profile).find((item) => item.content === '已确认事情')!
    database.update(profile, { id: item.id, revision: item.revision, status: 'confirmed' })
    const confirmed = database.item(profile, item.id)
    database.prepareConversationAnalysis(profile, ['a', 'b'])
    expect(database.pending(profile).map((row) => row.key)).toEqual(['todo'])
    expect(database.item(profile, item.id)).toEqual(confirmed)
    database.commitExtraction(profile, [pending], [])
    database.prepareConversationAnalysis(profile, ['a', 'b'])
    expect(database.pendingCount(profile)).toBe(0)
  } finally {
    database.close()
  }
})
