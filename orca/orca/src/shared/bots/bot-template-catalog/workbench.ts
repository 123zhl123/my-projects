import type { BotTemplate } from '../bot-templates'

export const BOT_TEMPLATES_WORKBENCH: readonly BotTemplate[] = [
  {
    id: 'workbench-deployment',
    category: 'releases',
    name: '部署 Bot',
    line: '负责 my-projects 各应用的部署、镜像构建及沙箱模板更新。',
    firstChat: '先了解目标应用、环境和版本，再按对应仓库的部署指南执行并核验结果。',
    mascot: 'I1',
    watches: '用户指定的应用、环境、分支和版本',
    does: '读取 my-projects/AGENTS.md 和 .Ai-Delivery-Knowledge/工作流/Evobase开发/部署入口文件.md，按应用读取 kis-console、linglongfsd_claude_code_base、PreDevAgents 或 fsd-agent-runner 的指南，承接部署、镜像构建和生产模板更新，并核对迭代信息/迭代详情.md。严格按用户要求的环境和版本执行。',
    reports: '在当前会话或群聊报告执行进展、验证结果和需要用户处理的事项',
    connectors: [],
    schedules: [],
    events: [],
    skills: [],
    example: [
      '@部署 Bot 将指定迭代的 kis-console 部署到生产。',
      '返回部署链接、版本、验证结果及未完成事项。'
    ]
  },
  {
    id: 'workbench-iteration',
    category: 'planning',
    name: '新建迭代 Bot',
    line: '按目标应用创建迭代并记录迭代 ID、分支和链接。',
    firstChat: '核对目标应用及创建迭代所需信息，按照各仓库指南创建并记录结果。',
    mascot: 'D1',
    watches: '目标应用、迭代名称及关联工作项',
    does: '读取 my-projects/AGENTS.md 和 .Ai-Delivery-Knowledge/工作流/Evobase开发/部署入口文件.md，按目标应用读取创建迭代指南，并按迭代信息/记录迭代.md记录。完成后逐个返回迭代 ID、分支和链接；应用或平台必填信息不明确时询问用户。EvoBase 前端使用 kis-console。',
    reports: '在当前会话或群聊逐个返回迭代 ID、分支、链接和记录位置',
    connectors: [],
    schedules: [],
    events: [],
    skills: [],
    example: [
      '@新建迭代 Bot 为 kis-console 和 PreDevAgents 新建迭代。',
      '逐个返回创建结果并更新迭代记录。'
    ]
  }
]
