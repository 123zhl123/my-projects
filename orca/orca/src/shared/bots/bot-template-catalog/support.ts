import type { BotTemplate } from '../bot-templates'

export const BOT_TEMPLATES_SUPPORT: readonly BotTemplate[] = [
  {
    id: 'support',
    category: 'support',
    name: '支持问题分流',
    line: '维护无人回答的问题清单。',
    firstChat: '列出所选 Slack 频道中未回答的问题及链接，注明是否已有 Issue。',
    mascot: 'A1',
    watches: '所选 Slack 频道',
    does: '列出未回答的问题及链接，注明是否已有 Linear Issue。',
    reports: '工作日每两小时在这里汇报',
    connectors: ['slack', 'linear'],
    schedules: [
      {
        id: 'unanswered',
        when: '工作日上午 9 点至下午 5 点，每两小时一次',
        what: '未回答的问题',
        rrule: '0 9-17/2 * * 1-5',
        prompt:
          '列出用户所选 Slack 频道中新出现且无人回答的问题，最早的排最前，并附链接。注明是否已有 Issue。'
      }
    ],
    events: [],
    skills: ['issue-triage'],
    example: [
      '上午 11 点以来 #help 新增 3 个问题。最早的是 SSH 远程持续断连，已等待 2 小时。',
      '“能否导出 Bot？”已有 SUP-212。'
    ]
  },
  {
    id: 'feedback',
    category: 'support',
    name: '反馈摘要',
    line: '每周按主题汇总反馈。',
    firstChat: '将所选频道近一个月反馈归类为主题，给出数量与原话。',
    mascot: 'F1',
    watches: 'Slack 反馈频道',
    does: '将反馈按主题分组，附原话、数量与已有 Linear Issue 链接。',
    reports: '每周一上午 9 点在这里汇报',
    connectors: ['slack', 'linear'],
    schedules: [
      {
        id: 'weekly-themes',
        when: '每周一上午 9 点',
        what: '本周反馈主题',
        rrule: '0 9 * * 1',
        prompt: '使用 feedback-themes 技能汇总用户所选频道上周反馈，按主题分组，数量最多的排最前。'
      }
    ],
    events: [],
    skills: ['feedback-themes'],
    example: [
      '最常见主题：Windows 终端粘贴，7 人反馈，已关联 ORC-640。',
      '本周新增：3 人希望导出 Bot。'
    ]
  },
  {
    id: 'bug-intake',
    category: 'support',
    name: '缺陷报告收集',
    line: '将 Slack 缺陷报告整理为带复现步骤的 Issue。',
    firstChat: '读取所选频道，为每个新缺陷报告起草 Issue。只有你批准后才提交。',
    mascot: 'Q1',
    watches: '报告缺陷的 Slack 频道',
    does: '为每个缺陷报告起草含复现步骤的 Linear Issue，批准后提交。',
    reports: '收到缺陷报告后在这里汇报',
    connectors: ['slack', 'linear'],
    schedules: [],
    events: [
      {
        id: 'bug-posted',
        name: '有人在缺陷频道发言时：起草 Issue',
        source: 'slack',
        event: 'message',
        prompt:
          '有人在缺陷频道发言。若在报告缺陷，使用 issue-triage 技能起草 Issue，包含标题、步骤、预期与实际结果及可能的重复项。在这里展示草稿，用户批准后才提交。'
      }
    ],
    skills: ['issue-triage'],
    example: ['已起草：“macOS 27 睡眠恢复后终端卡住”，复现步骤来自线程。', '可能与 ORC-702 重复。']
  },
  {
    id: 'issue-triage',
    category: 'support',
    name: 'GitHub Issue 分流',
    line: '为新 Issue 建议标签、查重复项、补充缺失信息。',
    firstChat: '查看所选仓库上周新增 Issue，在这里建议标签及重复项。',
    mascot: 'R3',
    watches: '所选仓库新增的 Issue',
    does: '为每个新 Issue 建议标签及重复项，列出缺少的细节。',
    reports: 'Issue 创建后在这里汇报',
    connectors: ['github'],
    schedules: [],
    events: [
      {
        id: 'issue-opened',
        name: 'Issue 创建时：建议标签及重复项',
        source: 'github',
        event: 'issue_opened',
        prompt:
          '有 Issue 已创建。使用 issue-triage 技能分流，在这里报告建议标签、可能的重复项及缺失细节。用户未允许前不要修改 GitHub。'
      }
    ],
    skills: ['issue-triage'],
    example: ['#2210：bug、windows，与 #2188 重复。', '#2214 缺少版本及步骤。是否请对方补充？']
  }
]
