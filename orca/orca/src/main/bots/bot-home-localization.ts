import { BOT_MEMORY_SEED_INTRO } from '../../shared/bot-memory-lines'

/** Translate only the old scaffold; authored facts, names, commands and links stay intact. */
export function localizedBotHomeText(path: string, text: string): string {
  if (path === 'MEMORY.md') {
    return text
      .replace(/^# Memory(?=\r?$)/m, '# 记忆')
      .replace(
        /^One line per fact, newest first\. Longer notes go in memory\/<topic>\.md\.(?=\r?$)/m,
        BOT_MEMORY_SEED_INTRO
      )
  }
  if (path !== 'SOUL.md') {
    return text
  }
  return text
    .replace(
      /^Describe (.+) here: what it is for, how it talks, and what it must never do\.(?=\r?$)/gm,
      '在这里描述 $1：用途、说话方式，以及绝不能做的事。'
    )
    .replace(/^## How I work(?=\r?$)/gm, '## 工作方式')
    .replace(/^## Never(?=\r?$)/gm, '## 禁止事项')
    .replace(/^- Watches: /gm, '- 关注范围：')
    .replace(/^- Does: /gm, '- 工作内容：')
    .replace(/^- Reports: /gm, '- 汇报方式：')
    .replace(/^- Automations to set up once my owner agrees: /gm, '- 征得用户同意后配置的自动化：')
    .replace(/^- Started from the (.+) template\.(?=\r?$)/gm, '- 基于 $1 模板创建。')
    .replace(
      /^- Change anything \(comments, labels, pull requests, posts anywhere but here\) until my owner says I can\. I start by reading and reporting only\.(?=\r?$)/gm,
      '- 未经用户允许，不作任何修改（包括评论、标签、PR 或在当前会话以外发布内容）。开始时只读取信息并汇报。'
    )
}
