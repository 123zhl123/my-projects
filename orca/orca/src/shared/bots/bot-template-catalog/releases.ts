import type { BotTemplate } from '../bot-templates'

export const BOT_TEMPLATES_RELEASES: readonly BotTemplate[] = [
  {
    id: 'release',
    category: 'releases',
    name: '发布就绪检查',
    line: '跟踪下一次发布的阻塞项。',
    firstChat: '维护简短的就绪清单：失败检查、待评审 PR、未解决阻塞项。',
    mascot: 'D1',
    watches: 'PR、检查与工作区',
    does: '维护简短的就绪清单：失败检查、待评审 PR、未解决阻塞项。',
    reports: '工作日早上在这里汇报',
    connectors: ['github'],
    schedules: [
      {
        id: 'readiness-list',
        when: '工作日上午 9 点',
        what: '发布就绪清单',
        rrule: '0 9 * * 1-5',
        prompt:
          '使用 release-readiness 技能更新发布就绪清单：失败检查、待评审 PR、未解决阻塞项。先说明已阻塞还是可发布。'
      }
    ],
    events: [],
    skills: ['release-readiness'],
    example: ['1.5 被一项失败检查阻塞：#4121 的类型检查。', '还有两个 PR 待评审：#4108、#4130。']
  },
  {
    id: 'release-notes',
    category: 'releases',
    name: '发布说明',
    line: '根据已合并 PR 起草下次发布说明。',
    firstChat: '查找上个发布标签，按新增、修复、变更三类起草说明，你可在这里编辑。',
    mascot: 'E1',
    watches: '自上次发布以来合并的 PR',
    does: '面向用户起草发布说明，分为新增、修复、变更三类。',
    reports: '你提出要求时在这里提供',
    connectors: ['github'],
    schedules: [],
    events: [],
    skills: ['release-notes-style'],
    example: ['1.5 草稿：新增 4 项、修复 9 项、变更 2 项。', '最大变化：Bot 可以共享技能。']
  },
  {
    id: 'ci-failures',
    category: 'releases',
    name: 'CI 失败分析',
    line: '解释失败检查，维护不稳定检查清单。',
    firstChat:
      '读取最近两周检查记录，列出不稳定检查，再解释开放 PR 的各项失败检查。只有你同意后才开始修复。',
    mascot: 'G1',
    watches: '所选仓库的检查运行记录',
    does: '区分偶发不稳定与真实失败，解释每项失败，维护不稳定检查清单。',
    reports: '每周一上午 9 点及检查失败后在这里汇报',
    connectors: ['github'],
    schedules: [
      {
        id: 'flaky-list',
        when: '每周一上午 9 点',
        what: '不稳定检查',
        rrule: '0 9 * * 1',
        prompt:
          '读取用户所选仓库上周的检查记录，用 ci-failure-triage 技能更新不稳定检查清单，最严重的排最前。'
      }
    ],
    events: [
      {
        id: 'check-failed',
        name: '检查失败时：区分偶发问题与真实失败',
        source: 'github',
        event: 'ci_failed',
        prompt:
          '有检查失败。若不是用户关注的分支，直接结束且不发消息；否则使用 ci-failure-triage 技能分类，在这里报告是真实失败、偶发问题还是基础设施问题，并说明原因。'
      }
    ],
    skills: ['ci-failure-triage'],
    needsSetup:
      'GitHub 尚无法按分支过滤失败，因此 Bot 会查看仓库的每次失败并跳过无关项，每次都会消耗一个回合。',
    example: [
      '#4130 类型检查：导出重命名后漏改两处调用，一个提交可修复。',
      '本周最不稳定：terminal-resize 测试，30 次中失败 4 次。'
    ]
  },
  {
    id: 'deploy-watch',
    category: 'releases',
    name: '部署跟进',
    line: '报告每次部署的变化，标出失败部署。',
    firstChat: '提供供部署工具调用的自动化地址，再根据此次部署包含的 PR 汇总变化。',
    mascot: 'I1',
    watches: '部署工具发来的调用',
    does: '根据部署包含的 PR 汇总变化，并标出失败部署。',
    reports: '每次部署后在这里汇报',
    connectors: ['github'],
    schedules: [],
    events: [
      {
        id: 'deploy-called',
        name: '部署工具调用时：汇总部署结果',
        source: 'webhook',
        event: 'call',
        prompt:
          '部署工具已调用。读取其内容，找出本次上线的 PR，在这里简短汇总。若失败，先说明失败。'
      }
    ],
    skills: [],
    needsSetup: '尚无部署工具连接器：需要你手动把自动化地址加入部署工具。',
    example: ['14:02 生产部署：5 个 PR，包含中继重试修复。', '预发部署在迁移步骤失败：字段已存在。']
  }
]
