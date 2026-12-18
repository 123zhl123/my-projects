import { BOT_NAME_MAX_LENGTH, botFolderName } from '../bot-types'
import {
  BOT_CONNECTOR_NAMES,
  BOT_TEMPLATE_CATEGORIES,
  BOT_TEMPLATES,
  type BotTemplate,
  type BotTemplateCategory,
  type BotTemplateSkill
} from './bot-templates'

/** What each of our skills teaches, as the template pages list it. */
export const BOT_TEMPLATE_SKILL_LINES: Record<BotTemplateSkill, string> = {
  'pr-review-checklist': '阅读差异，查找行为变化、缺失的测试和有风险的修改；每项发现都要注明出处',
  'bug-reproduction': '在寻找原因之前，先写下能重现 Bug 的确切步骤',
  'ci-failure-triage': '区分偶发的检查失败、真实失败和基础设施故障，并找出引入问题的提交',
  'release-readiness': '哪些事项会阻碍发布以及如何列出：检查、评审、未解决的阻碍项',
  'release-notes-style': '面向用户的说明：新增、修复、变更；不写重构和代号',
  'dependency-upgrade': '一次升级一组，阅读更新日志，运行测试，每组一个 PR',
  'security-checklist': '在更改中要检查的密钥、注入、鉴权检查和不安全的默认值',
  'issue-triage': '添加标签、查找重复项，并在一条评论中索取缺失的复现细节',
  'feedback-themes': '将反馈按主题归类，附上数量和简短引述；关联已有议题',
  'status-brief': '变化、受阻、待决策：十行以内的简报',
  'spec-format': '一页规格说明：问题、决策、范围、待定问题',
  'incident-timeline': '维护带时间戳的时间线，然后起草不追责的事后报告',
  'workspace-hygiene': '工作区何时算已完成或已废弃，以及移除前要检查什么'
}

/** A template event's name split into its trigger and what it does ("…: review it and post here"). */
export function botTemplateEventParts(name: string): { trigger: string; action: string | null } {
  const separator = /: |：\s*/.exec(name)
  if (!separator) {
    return { trigger: name, action: null }
  }
  const action = name.slice(separator.index + separator[0].length)
  return {
    trigger: name.slice(0, separator.index),
    action: action[0]?.toUpperCase() + action.slice(1)
  }
}

/** Whether a template matches a search: its name, line, category, connectors and skills. */
export function botTemplateMatches(
  template: BotTemplate,
  query: string,
  categoryLabel: (category: BotTemplateCategory) => string,
  // Why: translated pages still find a template by the words they show, and by its English.
  shownText: (english: string) => string = (english) => english
): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) {
    return true
  }
  const text = [
    template.name,
    template.line,
    shownText(template.name),
    shownText(template.line),
    categoryLabel(template.category),
    ...template.connectors.map((kind) => BOT_CONNECTOR_NAMES[kind]),
    ...template.skills
  ]
    .join(' ')
    .toLowerCase()
  return words.every((word) => text.includes(word))
}

/** The catalog in its category order, each category with the templates the search kept. */
export function botTemplateGroups(
  matches: (template: BotTemplate) => boolean
): { category: BotTemplateCategory; templates: BotTemplate[] }[] {
  return BOT_TEMPLATE_CATEGORIES.map((category) => ({
    category,
    templates: BOT_TEMPLATES.filter(
      (template) => template.category === category && matches(template)
    )
  })).filter((group) => group.templates.length > 0)
}

/** The template's name, or "Name 2", "Name 3"… when a bot already has it. */
export function freeBotName(name: string, taken: readonly string[]): string {
  const used = new Set(taken.map((entry) => entry.trim().toLowerCase()))
  if (!used.has(name.toLowerCase())) {
    return name
  }
  for (let index = 2; ; index++) {
    // Kept within the name limit, so a long name still makes a bot.
    const candidate = `${name.slice(0, BOT_NAME_MAX_LENGTH - ` ${index}`.length)} ${index}`
    if (!used.has(candidate.toLowerCase())) {
      return candidate
    }
  }
}

/** The folder for a new bot. A template's bot still under the name the template proposed (`shownName`,
 *  in the client's language, numbered as freeBotName numbers it) is filed under the template's English
 *  name, so a translated name doesn't leave it in `bot`; any other name files under itself. */
export function templateBotFolderName(
  botName: string,
  template: Pick<BotTemplate, 'name'> | null,
  shownName: string | undefined
): string {
  const numbering =
    shownName && botName.startsWith(shownName) ? botName.slice(shownName.length) : null
  return botFolderName(
    template && numbering !== null && /^( \d+)?$/.test(numbering)
      ? template.name + numbering
      : botName
  )
}
