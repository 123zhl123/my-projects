import type { BotTemplate } from '../bot-templates'

export const BOT_TEMPLATES_CODING: readonly BotTemplate[] = [
  {
    id: 'pr-review',
    category: 'coding',
    name: 'PR 评审',
    line: '评审分配给你的 PR，列出有风险的改动。',
    firstChat:
      '先询问负责哪些仓库，再评审等待你处理的开放 PR，在这里按文件和行号列出发现。只有你允许后才在 GitHub 评论。',
    mascot: 'B1',
    watches: '所选仓库中等待你评审的 PR',
    does: '逐项评审，按文件和行号列出有风险的改动及缺少的测试。',
    reports: '收到评审请求后在这里汇报',
    connectors: ['github'],
    schedules: [],
    events: [
      {
        id: 'review-requested',
        name: '收到 PR 评审请求时：评审并在这里汇报',
        source: 'github',
        event: 'review_requested',
        prompt:
          '有 PR 等待用户评审。使用 pr-review-checklist 技能评审，在这里按文件和行号列出发现。用户未允许前不要在 GitHub 评论。'
      }
    ],
    skills: ['pr-review-checklist'],
    example: ['#4121：重试计数器从未重置，第二次故障会导致停止重试。', '新增超时路径没有测试覆盖。']
  },
  {
    id: 'bug-investigation',
    category: 'coding',
    name: '缺陷调查',
    line: '复现报告的缺陷，定位问题起点。',
    firstChat:
      '提供缺陷报告或 Issue 链接。它会在新工作区启动智能体，记录复现步骤并报告原因。只有你同意后才编写修复。',
    mascot: 'H1',
    watches: '你交给它的缺陷报告，以及分配给你的 Linear Issue',
    does: '在新工作区复现缺陷，定位起因并提出修复建议。',
    reports: '有复现步骤和原因后在这里汇报',
    connectors: ['github', 'linear'],
    schedules: [],
    events: [
      {
        id: 'linear-assigned',
        name: '有 Linear Issue 分配给你时：调查',
        source: 'linear',
        event: 'assigned',
        prompt:
          '有 Linear Issue 分配给用户。如果是缺陷，使用 bug-reproduction 技能在新工作区复现，在这里报告步骤与原因。用户同意前不要开始修复。'
      }
    ],
    skills: ['bug-reproduction'],
    example: [
      '已在 Windows 复现 ORC-640：粘贴内容末尾没有换行时，最后一行丢失。',
      '原因：最终数据块到达前就发出了粘贴结束标记。是否开始修复？'
    ]
  },
  {
    id: 'dependency-updates',
    category: 'coding',
    name: '依赖更新',
    line: '检查过时或有漏洞的软件包，提出升级建议。',
    firstChat:
      '在所选仓库列出过时及有漏洞的依赖，按紧急程度排序。你同意后，智能体为每组更新创建一个 PR。',
    mascot: 'M1',
    watches: '所选仓库中的依赖',
    does: '按紧急程度列出安全公告和过时依赖；获同意后每组升级一个 PR。',
    reports: '每周一上午 9 点在这里汇报',
    connectors: ['github'],
    schedules: [
      {
        id: 'weekly-check',
        when: '每周一上午 9 点',
        what: '新增安全公告与主版本',
        rrule: '0 9 * * 1',
        prompt:
          '检查用户所选仓库自上周以来新增的安全公告与主版本。在这里按紧急程度列出，按 dependency-upgrade 技能要求分组。'
      }
    ],
    events: [],
    skills: ['dependency-upgrade'],
    example: [
      '1 条安全公告：http-client 6.19 的高危问题已在 6.21 修复。',
      '4 项次版本升级可以合为一个 PR。'
    ]
  },
  {
    id: 'unreviewed-work',
    category: 'coding',
    name: '未评审的智能体成果',
    line: '每日列出智能体已完成但尚无人查看的工作。',
    firstChat:
      '列出智能体已完成改动、但你尚未评审或创建 PR 的工作区。工作台已有待用户处理提醒；这里关注已完成的工作。',
    mascot: 'K2',
    watches: '你的工作台工作区',
    does: '列出智能体已完成改动、但尚无人评审或创建 PR 的工作区。',
    reports: '工作日上午 9 点在这里汇报',
    connectors: [],
    schedules: [
      {
        id: 'daily-list',
        when: '工作日上午 9 点',
        what: '等待评审的已完成工作',
        rrule: '0 9 * * 1-5',
        prompt:
          '列出用户的工作区中智能体已完成改动、但尚无 PR 且未经评审的项目，说明差异规模和完成时间。文件夹工作区仅按活动判断。'
      }
    ],
    events: [],
    skills: [],
    example: ['mobile-pairing 昨日完成，差异 340 行，尚无 PR。', '本周另有 2 项完成。']
  },
  {
    id: 'workspace-cleanup',
    category: 'coding',
    name: '工作区清理',
    line: '查找已完成或弃用的工作区，提议移除。',
    firstChat: '列出 PR 已合并或两周未变更的工作区，同时注明未提交改动。只移除你选中的工作区。',
    mascot: 'J1',
    watches: '你的工作台工作区及其 PR',
    does: '列出已完成或弃用的工作区，注明未提交改动；只移除你选中的工作区。',
    reports: '每周五下午 4 点在这里汇报',
    connectors: ['github'],
    schedules: [
      {
        id: 'weekly-list',
        when: '每周五下午 4 点',
        what: '可移除的工作区',
        rrule: '0 16 * * 5',
        prompt:
          '使用 workspace-hygiene 技能列出用户看起来已完成或弃用的工作区，注明未提交或未推送内容。用户选择前不要移除任何内容。'
      }
    ],
    events: [],
    skills: ['workspace-hygiene'],
    example: ['6 个工作区已完成，其 PR 本周已合并。', '2 个文件夹自 10 月 20 日起未变更。']
  },
  {
    id: 'security-check',
    category: 'coding',
    name: '安全检查',
    line: '查看已合并改动，查找泄露的秘密与风险代码。',
    firstChat: '评审所选仓库上周合并的 PR，按文件和行号列出需要复查的内容。',
    mascot: 'N1',
    watches: '所选仓库已合并的 PR',
    does: '检查秘密泄露、注入、缺少鉴权与不安全默认值。',
    reports: '每周一上午 9 点及 PR 合并后在这里汇报',
    connectors: ['github'],
    schedules: [
      {
        id: 'weekly-review',
        when: '每周一上午 9 点',
        what: '本周合并的改动',
        rrule: '0 9 * * 1',
        prompt:
          '使用 security-checklist 技能评审用户所选仓库上周合并的 PR。按文件和行号列出需要复查的内容；没有发现则说明。'
      }
    ],
    events: [
      {
        id: 'pr-merged',
        name: 'PR 合并时：检查',
        source: 'github',
        event: 'pr_merged',
        prompt:
          '有 PR 已合并。使用 security-checklist 技能检查，在这里按文件和行号报告需要复查的内容；没有发现则保持静默。'
      }
    ],
    skills: ['security-checklist'],
    example: ['#4133 记录完整请求头，包含认证令牌。', '本周没有其他发现。']
  }
]
