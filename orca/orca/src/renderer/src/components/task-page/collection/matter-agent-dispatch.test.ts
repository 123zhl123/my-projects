// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import {
  resolveMatterSourceMode,
  type CollectedMatter
} from '../../../../../shared/work-items/matter-collection-types'
import { matterExtractionScopeGuidelines } from '../../../../../shared/work-items/matter-collection-prompts'
import { composeMatterDispatchMessage } from './matter-dispatch-message'
import { matterFileSegmentKey } from './matter-display-formatting'

const sampleItem: CollectedMatter = {
  id: 'mail-1',
  title: '修复 EvoBase 生产定时任务停摆',
  category: 'bugfix',
  content: '### 根因\n调度未激活生产机房。\n\n### 待办\n确认 000421 与 WB009120 的验证结果。',
  status: 'pending',
  revision: 2,
  createdAt: 1796100000000,
  updatedAt: 1796100000000,
  sources: [
    {
      key: 'src-1',
      conversationId: 'conv-1',
      conversationName: 'EvoBase 排障群',
      messageId: 'm-1',
      senderName: '故黎',
      senderUserId: '000421',
      sentAt: 1796099000000,
      excerpt: '生产定时任务今天没有触发，工号 000421 和 WB009120 一起看下。',
      url: 'https://dingtalk.example.com/msg/1'
    }
  ]
}

describe('composeMatterDispatchMessage', () => {
  it('includes current todo status with an edited body even when raw records are omitted', () => {
    const result = composeMatterDispatchMessage({
      item: {
        ...sampleItem,
        content: '手动补充的执行方案',
        todo: {
          taskId: 'todo-a',
          subject: '来源标题',
          description: '',
          isDone: true,
          dueAt: 1796400000000,
          creator: '创建者',
          executors: ['执行人'],
          original: {}
        }
      },
      includeBody: true,
      includeMessages: false,
      extraInstruction: ''
    })
    expect(result.text).toContain('手动补充的执行方案')
    expect(result.text).toContain('待办状态：已完成')
    expect(result.text).toContain('截止时间：2026/12/5')
    expect(result.text).toContain('来源：蚂蚁钉待办 · todo-a')
    expect(result.text).not.toContain('原始待办记录（')
  })
  it('includes email body and messages by default and omits empty extra instruction', () => {
    const result = composeMatterDispatchMessage({
      item: sampleItem,
      includeBody: true,
      includeMessages: true,
      extraInstruction: ''
    })
    expect(result.isEmpty).toBe(false)
    expect(result.text).toContain('## 邮件正文')
    expect(result.text).toContain('标题：修复 EvoBase 生产定时任务停摆')
    expect(result.text).toContain('分类：问题修复')
    expect(result.text).toContain('## 邮件消息（共 1 条）')
    expect(result.text).toContain('故黎')
    expect(result.text).toContain('000421')
    expect(result.text).toContain('WB009120')
    expect(result.text).toContain('https://dingtalk.example.com/msg/1')
    expect(result.text).not.toContain('## 补充内容')
  })

  it('prefixes group @Bot mention and includes supplementary instructions when provided', () => {
    const result = composeMatterDispatchMessage({
      item: sampleItem,
      includeBody: true,
      includeMessages: false,
      extraInstruction: '先给出根因定位清单，再提交修复方案。',
      mentionBotName: '排查助手'
    })
    expect(result.isEmpty).toBe(false)
    expect(result.text.startsWith('@排查助手\n\n')).toBe(true)
    expect(result.text).toContain('## 邮件正文')
    expect(result.text).not.toContain('## 邮件消息')
    expect(result.text).toContain('## 补充内容\n\n先给出根因定位清单，再提交修复方案。')
  })

  it('returns empty state when all three sections are omitted', () => {
    const result = composeMatterDispatchMessage({
      item: sampleItem,
      includeBody: false,
      includeMessages: false,
      extraInstruction: '   '
    })
    expect(result).toEqual({ text: '', isEmpty: true })
  })

  it('appends cached local file paths to dispatched chat messages when downloaded', () => {
    const itemWithFile: CollectedMatter = {
      ...sampleItem,
      sources: [
        {
          ...sampleItem.sources[0],
          excerpt:
            '[文件] dws-ant.zip fileId: GZLxjv9VGQGllDRrIqD6bjBz86EDybno 注意：如需下载使用dws drive download命令下载'
        }
      ]
    }
    const cachedFiles = new Map([
      [
        matterFileSegmentKey('conv-1', 'm-1', 'drive', 'GZLxjv9VGQGllDRrIqD6bjBz86EDybno'),
        {
          localPath: '/tmp/matter-files/abc/dws-ant.zip',
          fileName: 'dws-ant.zip',
          sizeBytes: 1339062,
          extension: 'zip'
        }
      ]
    ])
    const result = composeMatterDispatchMessage({
      item: itemWithFile,
      includeBody: false,
      includeMessages: true,
      extraInstruction: '',
      cachedFiles
    })
    expect(result.text).toContain('本地文件：dws-ant.zip（/tmp/matter-files/abc/dws-ant.zip）')
  })
})

describe('source collection mode defaults', () => {
  it('defaults groups to all_useful and direct chats to personal_only while respecting overrides', () => {
    expect(resolveMatterSourceMode({ kind: 'group' })).toBe('all_useful')
    expect(resolveMatterSourceMode({ kind: 'direct' })).toBe('personal_only')
    expect(resolveMatterSourceMode({ kind: 'group', collectionMode: 'personal_only' })).toBe(
      'personal_only'
    )
    expect(resolveMatterSourceMode({ kind: 'direct', collectionMode: 'all_useful' })).toBe(
      'all_useful'
    )
    expect(matterExtractionScopeGuidelines('all_useful')).toContain('全部有用信息')
    expect(matterExtractionScopeGuidelines('personal_only')).toContain('仅与我相关')
  })
})
