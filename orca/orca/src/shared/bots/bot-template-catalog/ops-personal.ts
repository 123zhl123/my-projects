import type { BotTemplate } from '../bot-templates'

export const BOT_TEMPLATES_OPS: readonly BotTemplate[] = [
  {
    id: 'incident-notes',
    category: 'ops',
    name: '故障记录',
    line: '维护故障频道时间线，起草故障报告。',
    firstChat: '跟进所选故障频道及线程，维护带时间戳的时间线，结束后起草不追责的复盘报告。',
    mascot: 'H2',
    watches: '所选故障频道及线程',
    does: '维护带时间戳的时间线，再起草不追责的复盘报告。',
    reports: '故障期间及结束后在这里汇报',
    connectors: ['slack'],
    schedules: [],
    events: [
      {
        id: 'incident-posted',
        name: '故障频道有人发言时：补充时间线',
        source: 'slack',
        event: 'message',
        prompt:
          '故障频道有人发言。使用 incident-timeline 技能将重要内容加入时间线，并阅读其新开的线程。只有时间线变化时才发消息。'
      }
    ],
    skills: ['incident-timeline'],
    example: ['14:02 告警触发；14:09 开始回滚；14:21 错误恢复正常。', '复盘报告草稿已完成。']
  },
  {
    id: 'oncall-handoff',
    category: 'ops',
    name: '值班交接',
    line: '每周汇总告警、故障与未完成跟进。',
    firstChat: '阅读过去一周的告警频道和故障 Issue，编写交接。',
    mascot: 'B1',
    watches: '你的告警频道及故障 Issue',
    does: '汇总本周告警与故障，列出未完成跟进。',
    reports: '每周五下午 4 点在这里汇报',
    connectors: ['slack', 'linear'],
    schedules: [
      {
        id: 'weekly-handoff',
        when: '每周五下午 4 点',
        what: 'Handoff',
        rrule: '0 16 * * 5',
        prompt: '编写上周值班交接：按数量汇总告警，每次故障用一句话概括，列出未完成跟进及负责人。'
      }
    ],
    events: [],
    skills: ['incident-timeline'],
    needsSetup: '尚无呼叫告警工具连接器：只读取发布到 Slack 的告警。',
    example: ['12 次告警，2 次故障。cell-3 磁盘告警触发 5 次。', '还有 3 项跟进未完成。']
  }
]

export const BOT_TEMPLATES_PERSONAL: readonly BotTemplate[] = [
  {
    id: 'followup',
    category: 'personal',
    name: '待回复提醒',
    line: '提醒你尚欠的回复。',
    firstChat: '从 Slack 线程与 Issue 评论查找向你提出但未获回复的问题，以及你承诺要做的事。',
    mascot: 'E1',
    watches: 'Slack 线程与 Linear 评论',
    does: '查找向你提出但未获回复的问题，以及你承诺要做的事。',
    reports: '每天下午 4 点在这里汇报',
    connectors: ['slack', 'linear'],
    schedules: [
      {
        id: 'daily-owed',
        when: '每天下午 4 点',
        what: '尚待回应的内容',
        rrule: '0 16 * * *',
        prompt:
          '从 Slack 线程与 Linear 评论查找向用户提出但未获回复的问题，以及用户承诺要做的事。最早的排最前，并附链接。'
      }
    ],
    events: [],
    skills: [],
    example: ['2 天前你在 #design 告诉同事“我明天看看”。', 'ORC-881 昨天有一个向你提出的问题。']
  },
  {
    id: 'standup',
    category: 'personal',
    name: '每日站会记录',
    line: '你与智能体昨天完成了什么，接下来做什么。',
    firstChat:
      '根据工作区、已合并 PR 及状态变化的 Issue 编写昨日记录，你可以复制到团队阅读的位置。',
    mascot: 'O1',
    watches: '你的工作区、PR 与 Issue',
    does: '编写昨日记录和今日计划。',
    reports: '工作日上午 9 点在这里汇报',
    connectors: ['github', 'linear'],
    schedules: [
      {
        id: 'daily-notes',
        when: '工作日上午 9 点',
        what: '站会记录',
        rrule: '0 9 * * 1-5',
        prompt:
          '使用 status-brief 技能编写用户站会记录：昨天用户与智能体做了什么（工作区、已合并 PR、状态变化的 Issue），以及接下来做什么。'
      }
    ],
    events: [],
    skills: ['status-brief'],
    example: [
      '昨日：合并 #4121，中继重试。智能体完成 2 个工作区。',
      'Today: ORC-702, review #4130.'
    ]
  },
  {
    id: 'email-digest',
    category: 'personal',
    name: '邮件摘要',
    line: '每天两次列出需要你回复的邮件。',
    firstChat: '阅读今日收件箱，按最新优先列出需要你回复的邮件。绝不发送邮件。',
    mascot: 'I1',
    watches: '你的收件箱',
    does: '按最新优先列出需要你回复的邮件，绝不发送邮件。',
    reports: '工作日上午 9 点及下午 2 点在这里汇报',
    connectors: ['google'],
    schedules: [
      {
        id: 'morning',
        when: '工作日上午 9 点',
        what: '需要你回复的邮件',
        rrule: '0 9 * * 1-5',
        prompt:
          '列出昨天下午以来需要用户回复的邮件，最新优先，每封一行。跳过新闻简报与通知，绝不发送邮件。'
      },
      {
        id: 'afternoon',
        when: '工作日下午 2 点',
        what: '需要你回复的邮件',
        rrule: '0 14 * * 1-5',
        prompt:
          '列出今天上午以来需要用户回复的邮件，最新优先，每封一行。跳过新闻简报与通知，绝不发送邮件。'
      }
    ],
    events: [],
    skills: [],
    example: ['2 封需回复：安全评审日期及发票问题。', '已跳过 14 封新闻简报。']
  },
  {
    id: 'meeting-prep',
    category: 'personal',
    name: '会议准备',
    line: '会前列出相关 Issue、PR 与文档。',
    firstChat: '查看今日日历，为每场会议编写简短准备笔记。',
    mascot: 'S2',
    watches: '你的日历',
    does: '每场会议前列出相关 Issue、PR 与文档。',
    reports: '每场会议前在这里提供',
    connectors: ['google', 'github', 'linear'],
    schedules: [],
    events: [
      {
        id: 'meeting-soon',
        name: '会前 15 分钟：准备笔记',
        source: 'calendar',
        event: 'starting_soon',
        prompt:
          '一场会议将在 15 分钟后开始。编写简短准备笔记：参会人、相关 Issue、PR 与文档，并附链接。'
      }
    ],
    skills: [],
    example: ['11 点移动端同步会：ORC-902 需要决定，#4130 等待你处理。', '文档：“推送权限文案”。']
  }
]
