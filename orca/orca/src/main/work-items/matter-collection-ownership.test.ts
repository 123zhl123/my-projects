import { describe, expect, it } from 'vitest'
import { buildMatterReorganizePrompt } from '../../shared/work-items/matter-collection-prompts'
import type { MatterCollectionConfig } from '../../shared/work-items/matter-collection-types'
import {
  buildMatterIdentitySummary,
  isMatterSourceFromMe,
  textMentionsCurrentUser
} from '../../shared/work-items/matter-identity'
import { buildMatterExtractionPrompt } from './matter-collection-agent'
import { filterMisattributedFeatureExtractions } from './matter-collection-noise-filter'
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

describe('matter collection user identity and feature ownership attribution', () => {
  it('parses user identity names and preserves numeric, WB-prefixed, and leading-zero employee IDs', () => {
    expect(buildMatterIdentitySummary('corp:446055', '周洪立，花名初离（工号 446055）')).toEqual({
      raw: '周洪立，花名初离（工号 446055）',
      names: ['周洪立', '初离'],
      userIds: ['446055']
    })
    expect(buildMatterIdentitySummary('corp:WB001234', '张明，昵称小明')).toEqual({
      raw: '张明，昵称小明',
      names: ['张明', '小明'],
      userIds: ['WB001234']
    })
    expect(buildMatterIdentitySummary('corp:000123', '林青（工号 000123）')).toEqual({
      raw: '林青（工号 000123）',
      names: ['林青'],
      userIds: ['000123']
    })

    expect(
      isMatterSourceFromMe(
        { senderName: '林青', senderUserId: '000123' },
        { profile: 'corp:000123', identity: '林青' }
      )
    ).toBe(true)
    expect(
      isMatterSourceFromMe(
        { senderName: '林青', senderUserId: '123' },
        { profile: 'corp:000123', identity: '林青' }
      )
    ).toBe(false)
    expect(textMentionsCurrentUser('@初离 麻烦看下这个需求', config)).toBe(true)
    expect(textMentionsCurrentUser('负责人记给 知乐，优先级中', config)).toBe(false)
  })

  it('injects structured user identity, self-message flags, and strict ownership/noise rules into prompts', () => {
    const selfMsg: CollectedMessage = {
      key: 'm-self',
      profile,
      kind: 'group',
      conversationId: 'grp-evobase',
      conversationName: 'Evobase 建设开发群',
      messageId: 'msg-self',
      senderName: '初离',
      senderUserId: '446055',
      sentAt: 1796170000000,
      excerpt: '这个架构改造需求我来负责'
    }
    const otherMsg: CollectedMessage = {
      key: 'm-other',
      profile,
      kind: 'group',
      conversationId: 'grp-evobase',
      conversationName: 'Evobase 建设开发群',
      messageId: 'msg-other',
      senderName: '知乐',
      senderUserId: '998877',
      sentAt: 1796170001000,
      excerpt: '12月优化需求负责人记给知乐'
    }

    const extractPrompt = buildMatterExtractionPrompt({
      identity: config.identity,
      profile: config.profile,
      messages: [selfMsg, otherMsg],
      context: [],
      eligible: [],
      mode: 'all_useful'
    })

    expect(extractPrompt).toContain('仅限明确与本人直接相关')
    expect(extractPrompt).toContain('易小蓝')
    expect(extractPrompt).toContain('PR 审批')
    expect(extractPrompt).toContain('DIMA 创建')
    expect(extractPrompt).toContain('"称呼与花名":["周洪立","初离"]')
    expect(extractPrompt).toContain('"工号":["446055"]')
    expect(extractPrompt).toContain('"是否本人发送":true')

    const reorganizePrompt = buildMatterReorganizePrompt(
      config.identity,
      { sources: [selfMsg, otherMsg] },
      { profile: config.profile }
    )
    expect(reorganizePrompt).toContain('若该事项的负责人或执行方明确是他人而非本人，绝不能归类为 `feature`')
    expect(reorganizePrompt).toContain('"称呼与花名":["周洪立","初离"]')
    expect(reorganizePrompt).toContain('"工号":["446055"]')
  })

  it('blocks misattributed group feature items owned by someone else while keeping user-owned features', async () => {
    const otherOwnerMsg: CollectedMessage = {
      key: 'other-owner',
      profile,
      kind: 'group',
      conversationId: 'grp-evobase',
      conversationName: 'Evobase 建设开发群',
      messageId: 'other-owner',
      senderName: '知乐',
      senderUserId: '998877',
      sentAt: 1796170001000,
      excerpt: 'Evobase 项目12月优化范围确认，负责人记给知乐，两位前端同学按周承接'
    }
    const myGroupFeatureMsg: CollectedMessage = {
      key: 'my-feature',
      profile,
      kind: 'group',
      conversationId: 'grp-evobase',
      conversationName: 'Evobase 建设开发群',
      messageId: 'my-feature',
      senderName: '艾雅',
      sentAt: 1796170002000,
      excerpt: '@初离 知识库目录切换 V2 需要你负责开发，本周五前出方案'
    }
    const dmFeatureMsg: CollectedMessage = {
      key: 'dm-feature',
      profile,
      kind: 'direct',
      conversationId: 'dm-aiya',
      conversationName: '艾雅',
      messageId: 'dm-feature',
      senderName: '艾雅',
      sentAt: 1796170003000,
      excerpt: 'cop_user_tokens 模型字段改造这块我们按新方案推进'
    }

    const filtered = filterMisattributedFeatureExtractions(
      [
        {
          title: 'Evobase 12月优化需求建单',
          category: 'feature',
          content: '2026-12-02 在「Evobase 建设开发群」确认需求「evobase 项目12月优化」，负责人记给 知乐，优先级中。',
          people: ['知乐'],
          sourceKeys: ['other-owner']
        },
        {
          title: '知识库目录切换 V2 开发',
          category: 'feature',
          content: '负责知识库目录切换 V2 开发并在周五前出方案。',
          people: ['艾雅', '初离'],
          sourceKeys: ['my-feature']
        },
        {
          title: 'cop_user_tokens 模型字段改造',
          category: 'feature',
          content: '按私聊确认的新方案推进 cop_user_tokens 字段改造。',
          people: ['艾雅'],
          sourceKeys: ['dm-feature']
        }
      ],
      [otherOwnerMsg, myGroupFeatureMsg, dmFeatureMsg],
      config
    )

    expect(filtered.map((item) => item.title)).toEqual([
      '知识库目录切换 V2 开发',
      'cop_user_tokens 模型字段改造'
    ])

    // Verify processPendingMatters also enforces the ownership guard end-to-end
    const database = new MatterCollectionStore(':memory:')
    try {
      database.ingest([otherOwnerMsg, myGroupFeatureMsg])
      await processPendingMatters(
        database,
        {
          extract: async () => [
            {
              title: 'Evobase 12月优化需求建单',
              category: 'feature',
              content: '负责人记给 知乐，按周聚拢推进。',
              people: ['知乐'],
              sourceKeys: ['other-owner']
            },
            {
              title: '知识库目录切换 V2 开发',
              category: 'feature',
              content: '初离负责知识库目录切换 V2 开发。',
              people: ['艾雅', '初离'],
              sourceKeys: ['my-feature']
            }
          ]
        },
        config,
        new AbortController().signal,
        () => {}
      )
      expect(database.items(profile).map((item) => item.title)).toEqual(['知识库目录切换 V2 开发'])
    } finally {
      database.close()
    }
  })
})
