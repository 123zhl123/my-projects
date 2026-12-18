import { describe, expect, it, vi } from 'vitest'
import type { MatterCollectionConfig } from '../../shared/work-items/matter-collection-types'
import { classifyMatterGroupNoise, partitionMatterBatchByNoise } from './matter-collection-noise-filter'
import { processPendingMatters } from './matter-collection-processing'
import { MatterCollectionStore, type CollectedMessage } from './matter-collection-store'

const profile = 'ding123:446055'
const config: MatterCollectionConfig = {
  profile,
  identity: '周洪立，花名初离（工号 446055）',
  agentId: 'antigravity',
  model: 'gemini-4-hydrogen-high',
  enabled: true,
  intervalMinutes: 30,
  startAt: 1,
  sources: [
    {
      id: 'grp-evobase',
      name: 'Evobase 建设开发群',
      kind: 'group',
      scheduled: true,
      realtime: true
    },
    {
      id: 'dm-aiya',
      name: '艾雅',
      kind: 'direct',
      scheduled: true,
      realtime: false
    }
  ]
}

const makeGroupMsg = (
  key: string,
  senderName: string,
  excerpt: string,
  extra: Partial<CollectedMessage> = {}
): CollectedMessage => ({
  key,
  profile,
  kind: 'group',
  conversationId: 'grp-evobase',
  conversationName: 'Evobase 建设开发群',
  messageId: key,
  senderName,
  sentAt: 1796170000000,
  excerpt,
  ...extra
})

describe('matter collection deterministic group noise filtering', () => {
  it('filters 易小蓝 messages and automated patrol broadcasts in group chats', () => {
    expect(
      classifyMatterGroupNoise(
        makeGroupMsg('yxl-1', '易小蓝', '五仓库每日代码变更Review结论\n1. kis-console 无风险'),
        { config }
      )
    ).toBe('yi_xiao_lan')
    expect(
      classifyMatterGroupNoise(
        makeGroupMsg('yxl-2', '易小蓝', '知识库预授权成员 OpenAPI 上线，已完成灰度发布'),
        { config }
      )
    ).toBe('yi_xiao_lan')
    expect(
      classifyMatterGroupNoise(
        makeGroupMsg('yxl-3', '易小蓝', '项芽塔域知识库预授权链路回退'),
        { config }
      )
    ).toBe('yi_xiao_lan')
    expect(
      classifyMatterGroupNoise(
        makeGroupMsg('bot-1', '巡检机器人', '每日代码变更 Review 结论：全部通过'),
        { config }
      )
    ).toBe('bot_patrol')
  })

  it('filters group PR approval commands and bot approval/merge receipts (Screenshot 1)', () => {
    const prCmd = makeGroupMsg(
      'pr-cmd-1',
      '初离',
      '@Poolab approve https://code.alipay.com/re-agents/kis-console/pull_requests/892',
      { senderUserId: '446055' }
    )
    const prReceipt = makeGroupMsg(
      'pr-receipt-1',
      'Poolab',
      [
        '初离，搞定，PR #892（fix(knowledge): 知识库目录切换 V2 消费周期并清理废弃消费页与',
        '@Poolab approve https://code.alipay.com/re-agents/kis-console/pull_requests/892',
        '初离，搞定，PR #892（fix(knowledge): 知识库目录切换 V2 消费周期并清理废弃消费页与重复预取）已批准并合并完成 ✓ @初离',
        '来自 故黎 的云主机'
      ].join('\n'),
      { quotedMessageId: 'pr-cmd-1' }
    )

    expect(classifyMatterGroupNoise(prCmd, { config })).toBe('group_pr_approval')
    expect(classifyMatterGroupNoise(prReceipt, { config, quotedMessage: prCmd })).toBe(
      'group_pr_approval'
    )
  })

  it('filters group DIMA creation commands and bot creation receipts (Screenshot 2)', () => {
    const dimaCmd = makeGroupMsg(
      'dima-cmd-1',
      '知乐',
      '@Poolab 建立一个dima，evobase项目12月优化'
    )
    const dimaReceipt = makeGroupMsg(
      'dima-receipt-1',
      'Poolab',
      '2026-12-02 在「Evobase 建设开发群」创建 DIMA 需求「evobase 项目12月优化」，采用极简技改模板，负责人记给 知乐，优先级中。工作项链接：https://project.alipay.com/workItem?workItemId=2026120200121142822',
      { quotedMessageId: 'dima-cmd-1' }
    )

    expect(classifyMatterGroupNoise(dimaCmd, { config })).toBe('group_dima_creation')
    expect(classifyMatterGroupNoise(dimaReceipt, { config, quotedMessage: dimaCmd })).toBe(
      'group_dima_creation'
    )
  })

  it('preserves normal human discussions, PR review discussions, personal DIMA assignments, and direct messages', () => {
    // Normal PR technical review request in group
    expect(
      classifyMatterGroupNoise(
        makeGroupMsg(
          'discuss-pr',
          '艾雅',
          '@初离 麻烦 review 一下这个 PR https://code.alipay.com/re-agents/kis-console/pull_requests/901，消费周期边界逻辑想一起确认下'
        ),
        { config }
      )
    ).toBeNull()

    // Normal DIMA discussion mentioning current user in group
    expect(
      classifyMatterGroupNoise(
        makeGroupMsg(
          'discuss-dima',
          '艾雅',
          '@初离 12 月优化那个 dima 需求里，官方任务表拆分这块今天一起对齐下方案'
        ),
        { config }
      )
    ).toBeNull()

    // Direct assignment targeting current user (not a bot) to open a DIMA
    expect(
      classifyMatterGroupNoise(
        makeGroupMsg('assign-dima', '蓬山', '@初离 麻烦新建一个 dima 需求并负责跟进知识库重构排期'),
        { config }
      )
    ).toBeNull()

    // Normal team technical share / memo
    expect(
      classifyMatterGroupNoise(
        makeGroupMsg('memo-ok', '琢楠', '蚂蚁故障定级口径更新：P1 需在 15 分钟内通报'),
        { config }
      )
    ).toBeNull()

    // Direct message (私聊) must never be dropped by group noise filter
    const directPr: CollectedMessage = {
      ...makeGroupMsg(
        'dm-pr',
        '艾雅',
        '帮我 approve https://code.alipay.com/re-agents/kis-console/pull_requests/892'
      ),
      kind: 'direct',
      conversationId: 'dm-aiya',
      conversationName: '艾雅'
    }
    expect(classifyMatterGroupNoise(directPr, { config })).toBeNull()
  })

  it('skips agent extraction for all-noise batches and isolates real messages in mixed batches', async () => {
    const database = new MatterCollectionStore(':memory:')
    const extract = vi.fn(async (_identity, batch: CollectedMessage[]) =>
      batch.map((row) => ({
        title: '消费周期重构方案对齐',
        category: 'feature' as const,
        content: `跟进 ${row.excerpt}`,
        sourceKeys: [row.key]
      }))
    )

    try {
      const noiseOnly = [
        makeGroupMsg('n1', '易小蓝', '五仓库每日代码变更Review结论', { sentAt: 1000 }),
        makeGroupMsg(
          'n2',
          '初离',
          '@Poolab approve https://code.alipay.com/re-agents/kis-console/pull_requests/892',
          { sentAt: 1001, senderUserId: '446055' }
        ),
        makeGroupMsg('n3', '知乐', '@Poolab 建立一个dima，evobase项目12月优化', { sentAt: 1002 })
      ]
      database.ingest(noiseOnly)
      await processPendingMatters(
        database,
        { extract },
        config,
        new AbortController().signal,
        () => {}
      )
      expect(extract).not.toHaveBeenCalled()
      expect(database.pendingCount(profile)).toBe(0)
      expect(database.items(profile)).toEqual([])

      // Mixed batch: noise + real feature discussion
      const mixedNoise = makeGroupMsg(
        'm-noise',
        'Poolab',
        '初离，搞定，PR #892 已批准并合并完成 ✓ @初离\n来自 故黎 的云主机',
        { sentAt: 2000 }
      )
      const mixedReal = makeGroupMsg(
        'm-real',
        '艾雅',
        '@初离 官方任务表拆分需求需要你评估下新表字段设计',
        { sentAt: 2001 }
      )
      database.ingest([mixedNoise, mixedReal])
      const partition = partitionMatterBatchByNoise([mixedNoise, mixedReal], [], config)
      expect(partition.ignored.map((m) => m.key)).toEqual(['m-noise'])
      expect(partition.kept.map((m) => m.key)).toEqual(['m-real'])

      await processPendingMatters(
        database,
        { extract },
        config,
        new AbortController().signal,
        () => {}
      )
      expect(extract).toHaveBeenCalledTimes(1)
      const passedBatch = extract.mock.calls[0][1] as CollectedMessage[]
      expect(passedBatch.map((row) => row.key)).toEqual(['m-real'])
      expect(database.pendingCount(profile)).toBe(0)
      expect(database.items(profile)).toHaveLength(1)
      expect(database.items(profile)[0].sources.map((s) => s.key)).toEqual(['m-real'])
    } finally {
      database.close()
    }
  })
})
