import { describe, expect, it } from 'vitest'
import { buildMatterReorganizePrompt } from '../../../../../shared/work-items/matter-collection-prompts'
import {
  extractMatterIdentityNames,
  extractMatterProfileUserId,
  formatMatterCompactTime,
  formatMatterDetailTime,
  formatMatterSourceIdentity,
  isMatterSourceFromMe,
  normalizeMatterMarkdown,
  parseMatterExcerpt,
  parseMatterExcerptSegments,
  resolveMatterDetailParts,
  resolveMatterTitle,
  splitMatterContent,
  summarizeMatterSources
} from './matter-display-formatting'

describe('matter-display-formatting', () => {
  it('normalizes inner spaces in bold spans without modifying code spans', () => {
    const input =
      '**背景与讨论（表设计） **：说明 `**keep spaces **` 与\n```\n**code **\n```\n**需要本人注意/跟进**：回复艾雅'
    expect(normalizeMatterMarkdown(input)).toBe(
      '**背景与讨论（表设计）**：说明 `**keep spaces **` 与\n```\n**code **\n```\n**需要本人注意/跟进**：回复艾雅'
    )
  })

  it('splits a concise lead paragraph from structured markdown body', () => {
    const content = [
      '艾雅在私聊中对官方定时任务表设计提出疑问，部分问题尚未答复。',
      '**背景与讨论（表设计） **：为什么不直接在 `cop_kis_knowledge_evolution_task` 上加字段。',
      '**需要本人注意/跟进**：解释清楚单独建表的取舍。'
    ].join('\n\n')
    expect(splitMatterContent(content)).toEqual({
      listTitle: '艾雅在私聊中对官方定时任务表设计提出疑问，部分问题尚未答复。',
      headline: '艾雅在私聊中对官方定时任务表设计提出疑问，部分问题尚未答复。',
      body: '**背景与讨论（表设计）**：为什么不直接在 `cop_kis_knowledge_evolution_task` 上加字段。\n\n**需要本人注意/跟进**：解释清楚单独建表的取舍。'
    })
  })

  it('keeps single-paragraph and heading-led content unsplit while stripping markdown for listTitle', () => {
    const structured = '**需要本人跟进**：补齐 `uuid` 注册说明'
    expect(splitMatterContent(structured)).toEqual({
      listTitle: '需要本人跟进：补齐 uuid 注册说明',
      headline: null,
      body: '**需要本人跟进**：补齐 `uuid` 注册说明'
    })
  })

  it('deduplicates direct-message conversation and sender names', () => {
    expect(formatMatterSourceIdentity('艾雅', '艾雅')).toEqual({
      primary: '艾雅',
      secondary: null,
      isDirect: true
    })
    expect(formatMatterSourceIdentity('研发群', '艾雅')).toEqual({
      primary: '研发群',
      secondary: '艾雅',
      isDirect: false
    })
  })

  it('treats direct-message reply threads as direct chats while keeping group senders', () => {
    const base = {
      key: 'k1',
      conversationId: 'c1',
      messageId: 'm1',
      sentAt: 1796110000000,
      excerpt: 'hello'
    }
    expect(
      summarizeMatterSources([
        { ...base, conversationName: '艾雅', senderName: '艾雅' },
        { ...base, key: 'k2', conversationName: '艾雅', senderName: '初离' }
      ])
    ).toEqual({
      conversationLabel: '艾雅',
      participantLabel: null,
      isDirect: true,
      conversationCount: 1
    })
    expect(
      summarizeMatterSources([
        { ...base, conversationName: '知识工程研发群', senderName: '蓬山' },
        { ...base, key: 'k2', conversationName: '知识工程研发群', senderName: '初离' }
      ])
    ).toEqual({
      conversationLabel: '知识工程研发群',
      participantLabel: '蓬山 等 2 人',
      isDirect: false,
      conversationCount: 1
    })
  })

  it('extracts JSON quoted message payloads cleanly', () => {
    const excerpt = '我这边看了一下\n引用消息：{"senderName":"艾雅","content":"为啥不直接加个字段"}'
    expect(parseMatterExcerpt(excerpt)).toEqual({
      body: '我这边看了一下',
      quoted: { sender: '艾雅', text: '为啥不直接加个字段' }
    })
    expect(parseMatterExcerpt('普通消息')).toEqual({ body: '普通消息', quoted: null })
  })

  it('formats same-day, yesterday, and older timestamps compactly', () => {
    const now = new Date(2026, 11, 1, 16, 0, 0).getTime()
    expect(formatMatterCompactTime(new Date(2026, 11, 1, 15, 42).getTime(), now)).toBe('15:42')
    expect(formatMatterCompactTime(new Date(2026, 10, 30, 9, 5).getTime(), now)).toBe('昨天')
    expect(formatMatterCompactTime(new Date(2026, 10, 28, 9, 5).getTime(), now)).toBe('11/28')
    expect(formatMatterDetailTime(new Date(2026, 11, 1, 15, 42).getTime(), now)).toBe('今天 15:42')
    expect(formatMatterDetailTime(new Date(2026, 10, 28, 9, 5).getTime(), now)).toBe(
      '11月28日 09:05'
    )
  })

  it('prefers explicit concise matter title and deduplicates matching first paragraph', () => {
    const withTitle = {
      title: '补充三个系统到代码架构分析',
      content: '**背景**：将三个系统纳入仓库分析。\n\n**最新状态**：已完成定时配置。'
    }
    expect(resolveMatterTitle(withTitle)).toBe('补充三个系统到代码架构分析')
    expect(resolveMatterDetailParts(withTitle)).toEqual({
      listTitle: '补充三个系统到代码架构分析',
      headline: '补充三个系统到代码架构分析',
      body: '**背景**：将三个系统纳入仓库分析。\n\n**最新状态**：已完成定时配置。'
    })

    const withDuplicateLead = {
      title: '排查周日 CPU 异常',
      content: '排查周日 CPU 异常。\n\n**现状**：停调后仍打爆。'
    }
    expect(resolveMatterDetailParts(withDuplicateLead)).toEqual({
      listTitle: '排查周日 CPU 异常',
      headline: '排查周日 CPU 异常',
      body: '**现状**：停调后仍打爆。'
    })

    expect(resolveMatterTitle({ content: '旧事项首句。\n\n详细说明。' })).toBe('旧事项首句。')
  })

  it('identifies current user messages across numeric, WB, and leading-zero IDs plus identity aliases', () => {
    expect(extractMatterProfileUserId('ding42f1731ef067e4ae:446055')).toBe('446055')
    expect(extractMatterProfileUserId('corp:WB001234')).toBe('WB001234')
    expect(extractMatterProfileUserId('corp:000123')).toBe('000123')

    const config = {
      profile: 'ding42f1731ef067e4ae:446055',
      identity: '周洪立（工号 446055），花名初离；收集明确交给我、提醒我注意或由我承诺的事情。'
    }
    expect(extractMatterIdentityNames(config.identity)).toEqual(['周洪立', '初离'])
    expect(isMatterSourceFromMe({ senderName: '初离' }, config)).toBe(true)
    expect(isMatterSourceFromMe({ senderName: '周洪立' }, config)).toBe(true)
    expect(isMatterSourceFromMe({ senderName: '艾雅' }, config)).toBe(false)
    expect(isMatterSourceFromMe({ senderName: '初离', senderUserId: '999999' }, config)).toBe(false)
    expect(isMatterSourceFromMe({ senderName: '某别名', senderUserId: '446055' }, config)).toBe(
      true
    )

    // Leading-zero and WB IDs must match strictly as strings without numeric coercion.
    expect(
      isMatterSourceFromMe(
        { senderName: '外部同学', senderUserId: 'WB001234' },
        { profile: 'corp:WB001234', identity: '外部同学' }
      )
    ).toBe(true)
    expect(
      isMatterSourceFromMe(
        { senderName: '新同学', senderUserId: '000123' },
        { profile: 'corp:000123', identity: '新同学' }
      )
    ).toBe(true)
    expect(
      isMatterSourceFromMe(
        { senderName: '新同学', senderUserId: '123' },
        { profile: 'corp:000123', identity: '新同学' }
      )
    ).toBe(false)
  })

  it('parses inline image tags, preserves surrounding text, and strips DWS download boilerplate', () => {
    const excerpt =
      '[图片消息](mediaId=@lQLPKHyDRybvlCnNAxPNB5-w8aFKwljJ9I4K3YCFgMY9AA)是不是用的SQL方式呀，我发现我增加一个字段硬是咬我挨个填备注\n注意：如需下载使用dws chat message download-media命令下载'
    expect(parseMatterExcerptSegments(excerpt)).toEqual([
      { kind: 'image', mediaId: '@lQLPKHyDRybvlCnNAxPNB5-w8aFKwljJ9I4K3YCFgMY9AA' },
      { kind: 'text', text: '是不是用的SQL方式呀，我发现我增加一个字段硬是咬我挨个填备注' }
    ])

    const multiImage =
      '先看这两张图\n[图片消息](mediaId=$img1)\n中间说明\n[图片消息](mediaId=$img2)\n（注意：如需下载使用dws chat message download-media命令下载）'
    expect(parseMatterExcerptSegments(multiImage)).toEqual([
      { kind: 'text', text: '先看这两张图' },
      { kind: 'image', mediaId: '$img1' },
      { kind: 'text', text: '中间说明' },
      { kind: 'image', mediaId: '$img2' }
    ])

    const quotedWithId = parseMatterExcerpt(
      '回复如下\n引用消息：{"openMessageId":"msg-quoted-1","senderName":"艾雅","content":"[图片消息](mediaId=@q1)"}'
    )
    expect(quotedWithId).toEqual({
      body: '回复如下',
      quoted: {
        sender: '艾雅',
        text: '[图片消息](mediaId=@q1)',
        messageId: 'msg-quoted-1'
      }
    })
  })

  it('parses file and media attachments across historical text formats and structured resources', () => {
    const dwsFileExcerpt =
      '[文件] dws-ant.zip fileId: GZLxjv9VGQGllDRrIqD6bjBz86EDybno 注意：如需下载使用dws drive download命令下载'
    expect(parseMatterExcerptSegments(dwsFileExcerpt)).toEqual([
      {
        kind: 'file',
        source: 'drive',
        resourceId: 'GZLxjv9VGQGllDRrIqD6bjBz86EDybno',
        fileName: 'dws-ant.zip',
        mediaKind: 'file'
      }
    ])

    const mixedExcerpt = [
      '请先看这份材料',
      '[图片消息](mediaId=@img1)',
      '[文件] 2026 Q4 [终版] 方案 (v2).pdf fileId: PDF_ID_1 spaceId: 29289837364 注意：如需下载使用dws drive download命令下载',
      '[文件] 预算表.xlsx spaceId: 29289837364 fileId: XLSX_ID_2',
      '[文件] README fileId=README_ID_3',
      '[视频消息](mediaId=@vid1)',
      '[语音消息](mediaId=@aud1)',
      '有问题直接群里说'
    ].join('\n')
    expect(parseMatterExcerptSegments(mixedExcerpt)).toEqual([
      { kind: 'text', text: '请先看这份材料' },
      { kind: 'image', mediaId: '@img1' },
      {
        kind: 'file',
        source: 'drive',
        resourceId: 'PDF_ID_1',
        fileName: '2026 Q4 [终版] 方案 (v2).pdf',
        spaceId: '29289837364',
        mediaKind: 'file'
      },
      {
        kind: 'file',
        source: 'drive',
        resourceId: 'XLSX_ID_2',
        fileName: '预算表.xlsx',
        spaceId: '29289837364',
        mediaKind: 'file'
      },
      {
        kind: 'file',
        source: 'drive',
        resourceId: 'README_ID_3',
        fileName: 'README',
        mediaKind: 'file'
      },
      {
        kind: 'file',
        source: 'media',
        resourceId: '@vid1',
        fileName: '视频消息',
        mediaKind: 'video'
      },
      {
        kind: 'file',
        source: 'media',
        resourceId: '@aud1',
        fileName: '语音消息',
        mediaKind: 'audio'
      },
      { kind: 'text', text: '有问题直接群里说' }
    ])

    // Plain text mentioning [文件] without an ID remains text.
    expect(parseMatterExcerptSegments('[文件] 还没传完，稍等')).toEqual([
      { kind: 'text', text: '[文件] 还没传完，稍等' }
    ])

    // Structured attachments enrich parsed segments without duplicating and fill missing ones.
    expect(
      parseMatterExcerptSegments(dwsFileExcerpt, [
        {
          kind: 'file',
          source: 'drive',
          resourceId: 'GZLxjv9VGQGllDRrIqD6bjBz86EDybno',
          spaceId: '29289837364',
          url: 'https://alidocs.dingtalk.com/i/nodes/GZLxjv9VGQGllDRrIqD6bjBz86EDybno'
        },
        {
          kind: 'file',
          source: 'drive',
          resourceId: 'EXTRA_FILE_2',
          name: '补充说明.docx'
        }
      ])
    ).toEqual([
      {
        kind: 'file',
        source: 'drive',
        resourceId: 'GZLxjv9VGQGllDRrIqD6bjBz86EDybno',
        fileName: 'dws-ant.zip',
        spaceId: '29289837364',
        url: 'https://alidocs.dingtalk.com/i/nodes/GZLxjv9VGQGllDRrIqD6bjBz86EDybno',
        mediaKind: 'file'
      },
      {
        kind: 'file',
        source: 'drive',
        resourceId: 'EXTRA_FILE_2',
        fileName: '补充说明.docx',
        mediaKind: 'file'
      }
    ])
  })

  it('builds the full reorganize prompt with writing rules, user identity, and source messages', () => {
    const prompt = buildMatterReorganizePrompt(
      '周洪立（工号 446055），花名初离',
      {
        sources: [
          {
            key: 'k1',
            conversationId: 'c1',
            conversationName: '艾雅',
            messageId: 'm1',
            senderName: '艾雅',
            sentAt: Date.parse('2026-12-01T15:37:00+08:00'),
            excerpt: '为什么注册要前端传 uuid？'
          }
        ]
      },
      { prettyJson: true }
    )
    expect(prompt).toContain('严格禁止对话体和聊天流水账')
    expect(prompt).toContain('周洪立（工号 446055），花名初离')
    expect(prompt).toContain('为什么注册要前端传 uuid？')
    expect(prompt).toContain('2026-12-01T15:37:00.000+08:00')
  })
})
