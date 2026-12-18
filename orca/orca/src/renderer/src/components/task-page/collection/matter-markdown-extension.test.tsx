// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import CommentMarkdown from '@/components/comment-markdown/CommentMarkdown'
import {
  collectMatterPersonNames,
  createMatterMarkdownExtension,
  splitTextByPersonNames
} from './matter-markdown-extension'

afterEach(cleanup)

describe('matter-markdown-extension', () => {
  it('collects people from model metadata, sources, quoted senders, direct contacts, and identity while filtering stopwords', () => {
    const names = collectMatterPersonNames(
      {
        people: ['衡德', '本人', '团队', '故黎'],
        sources: [
          {
            key: 'k1',
            conversationId: 'c1',
            conversationName: '研发群',
            messageId: 'm1',
            senderName: '故黎',
            sentAt: 1,
            excerpt: '请跟进\n引用消息：{"senderName":"蓬山","content":"原始报错"}'
          }
        ]
      },
      {
        identity: '周洪立（工号 446055），花名初离',
        sources: [
          {
            id: 'dm-1',
            name: '艾雅',
            kind: 'direct',
            scheduled: true,
            realtime: false
          },
          {
            id: 'grp-1',
            name: '研发群',
            kind: 'group',
            scheduled: true,
            realtime: true
          }
        ]
      },
      ['镓楠']
    )

    expect(names).toContain('衡德')
    expect(names).toContain('故黎')
    expect(names).toContain('蓬山')
    expect(names).toContain('艾雅')
    expect(names).toContain('周洪立')
    expect(names).toContain('初离')
    expect(names).toContain('镓楠')
    expect(names).not.toContain('本人')
    expect(names).not.toContain('团队')
    expect(names).not.toContain('研发群')
  })

  it('matches Chinese and ASCII person names cleanly with word boundaries for ASCII', () => {
    expect(splitTextByPersonNames('已协调衡德加急，通知故黎跟进。', ['衡德', '故黎'])).toEqual([
      { text: '已协调', isPerson: false },
      { text: '衡德', isPerson: true },
      { text: '加急，通知', isPerson: false },
      { text: '故黎', isPerson: true },
      { text: '跟进。', isPerson: false }
    ])
    expect(splitTextByPersonNames('Ask Alice about AliceBot and Li in Linux.', ['Alice', 'Li'])).toEqual([
      { text: 'Ask ', isPerson: false },
      { text: 'Alice', isPerson: true },
      { text: ' about AliceBot and ', isPerson: false },
      { text: 'Li', isPerson: true },
      { text: ' in Linux.', isPerson: false }
    ])
  })

  it('renders standalone section headings, highlighted person pills, and styled links without highlighting technical nouns', () => {
    const content = [
      'EvoBase 新版定时任务停摆。',
      '根因：生产 ZONE 为 STANDBY，cop_scheduled_handoff 无触发记录。',
      '**处理与状态**：协调衡德加急后已开启，排查记录：https://yuque.antfin.com/bvwa8n/vump3z/yz3mxq05h8g5v8h2',
      '### 待办',
      '请故黎核对 `cop_scheduled_handoff` 状态，并同步衡德。'
    ].join('\n\n')
    const extension = createMatterMarkdownExtension(['衡德', '故黎'])
    const { container } = render(
      <CommentMarkdown
        variant="document"
        content={content}
        singleTildeStrikethrough={false}
        unknownHtmlAsText
        extension={extension}
      />
    )

    const headings = Array.from(container.querySelectorAll('h3')).map((node) => node.textContent)
    expect(headings).toEqual(['根因', '处理与状态', '待办'])

    const personChips = Array.from(container.querySelectorAll('[data-matter-person]')).map(
      (node) => node.textContent
    )
    expect(personChips).toEqual(['衡德', '故黎', '衡德'])

    const link = screen.getByRole('link', {
      name: /https:\/\/yuque\.antfin\.com\/bvwa8n\/vump3z\/yz3mxq05h8g5v8h2/
    })
    expect(link.getAttribute('href')).toBe(
      'https://yuque.antfin.com/bvwa8n/vump3z/yz3mxq05h8g5v8h2'
    )
  })

  it('promotes single-newline legacy section labels into standalone headings', () => {
    const content = '背景：现象概述\n根因：未激活生产调度\n待办：通知故黎确认'
    const extension = createMatterMarkdownExtension(['故黎'])
    const { container } = render(
      <CommentMarkdown
        variant="document"
        content={content}
        singleTildeStrikethrough={false}
        unknownHtmlAsText
        extension={extension}
      />
    )
    const headings = Array.from(container.querySelectorAll('h3')).map((node) => node.textContent)
    expect(headings).toEqual(['背景', '根因', '待办'])
    expect(container.querySelectorAll('[data-matter-person]').length).toBe(1)
  })
})
