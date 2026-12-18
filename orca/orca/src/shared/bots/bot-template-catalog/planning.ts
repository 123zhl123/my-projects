import type { BotTemplate } from '../bot-templates'

export const BOT_TEMPLATES_PLANNING: readonly BotTemplate[] = [
  {
    id: 'briefing',
    category: 'planning',
    name: '项目简报',
    line: '每周汇总所选项目。',
    firstChat: '说明所选项目的变化、阻塞项及待决定内容。',
    mascot: 'G1',
    watches: 'Linear 项目与 GitHub 仓库',
    does: '说明变化、阻塞项及待决定内容。',
    reports: '每周五下午 3 点在这里汇报',
    connectors: ['github', 'linear'],
    schedules: [
      {
        id: 'weekly-brief',
        when: '每周五下午 3 点',
        what: '项目简报',
        rrule: '0 15 * * 5',
        prompt: '使用 status-brief 技能编写用户所选项目的本周简报：变化、阻塞项、待决定内容。'
      }
    ],
    events: [],
    skills: ['status-brief'],
    example: ['移动端 v2：关闭 6 个 Issue，2 项等待设计。', '待决定：ORC-902，推送权限文案。']
  },
  {
    id: 'docs-upkeep',
    category: 'planning',
    name: '文档维护',
    line: '找出已与合并代码不符的文档。',
    firstChat: '读取上周已合并 PR，列出内容已不正确的文档页面。',
    mascot: 'L2',
    watches: '所选仓库已合并 PR 及文档',
    does: '列出与已合并内容不符的文档页面，指出错误行。',
    reports: '每周三上午 10 点在这里汇报',
    connectors: ['github'],
    schedules: [
      {
        id: 'weekly-docs',
        when: '每周三上午 10 点',
        what: '待更新文档',
        rrule: '0 10 * * 3',
        prompt:
          '读取用户所选仓库上周已合并 PR，列出内容已不正确的文档，说明页面、行号和发生的变化。'
      }
    ],
    events: [],
    skills: [],
    example: [
      'docs/remote.md 仍称 SSH 需要重启，#4108 已移除此限制。',
      '另有 1 页仍使用旧设置名称。'
    ]
  },
  {
    id: 'spec-drafts',
    category: 'planning',
    name: '规格起草',
    line: '将讨论整理为可分享的简短规格。',
    firstChat: '提供 Slack 线程或文档，它会起草一页规格，并询问未决事项。',
    mascot: 'T1',
    watches: '交给它的 Slack 线程与文档',
    does: '起草一页规格：问题、决定、范围、未决问题。',
    reports: '你提出要求时在这里提供',
    connectors: ['slack', 'google'],
    schedules: [],
    events: [],
    skills: ['spec-format'],
    example: ['草稿：“Bot 共享 v2”。3 项决定，2 个未决问题。', '已保存为你的云盘文档。']
  },
  {
    id: 'backlog-cleanup',
    category: 'planning',
    name: '待办清理',
    line: '查找长期未处理、重复或无负责人的 Issue。',
    firstChat: '列出所选团队中 60 天未更新、可能重复或没有负责人的 Issue。',
    mascot: 'P3',
    watches: '所选团队的 Linear Issue',
    does: '列出长期未处理、可能重复或无负责人的 Issue。',
    reports: '每月 1 日在这里汇报',
    connectors: ['linear'],
    schedules: [
      {
        id: 'monthly-list',
        when: '每月 1 日上午 9 点',
        what: '待清理清单',
        rrule: '0 9 1 * *',
        prompt:
          '列出团队中 60 天未更新的 Linear Issue、可能重复项（使用 issue-triage 技能）及无负责人项。用户明确要求前不修改。'
      }
    ],
    events: [],
    skills: ['issue-triage'],
    example: ['14 个 Issue 自 8 月以来未更新。', 'ORC-511 与 ORC-688 看起来是同一个缺陷。']
  }
]
