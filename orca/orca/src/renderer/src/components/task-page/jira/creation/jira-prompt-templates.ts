import type { JiraIssue } from '../../../../../../shared/jira/jira-types'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'

export function buildJiraIssuePrompt(issue: JiraIssue): string {
  return `完成 Jira Issue ${issue.key}：${issue.title}

${issue.url}${issue.description?.trim() ? `\n\n${issue.description.trim()}` : ''}`
}

export function getJiraPromptTemplates(t: Translate = translate) {
  return [
    {
      id: 'implementation',
      label: t('jira.prompt.implementation', '开始实现'),
      text: '实现以下 Jira Issue。查看现有代码，修改并验证。\n\n$jira-issue\n\n$other-prompt'
    },
    {
      id: 'bug',
      label: t('jira.prompt.bug', '调查缺陷'),
      text: '调查此 Jira Issue，复现问题、解释原因，提出有证据的修复建议。\n\n$jira-issue\n\n$other-prompt'
    },
    {
      id: 'test-plan',
      label: t('jira.prompt.testPlan', '编写测试计划'),
      text: '为此 Jira Issue 编写测试计划，覆盖正常行为、边界情况和回归问题。\n\n$jira-issue\n\n$other-prompt'
    },
    {
      id: 'pr-summary',
      label: t('jira.prompt.prSummary', '起草 PR 概要'),
      text: '为此 Jira Issue 起草 PR 概要，说明问题、改动、验证及剩余风险，不把未经验证的工作说成已完成。\n\n$jira-issue\n\n$other-prompt'
    }
  ]
}

export function renderJiraPromptTemplate(
  template: string,
  issue: JiraIssue,
  otherPrompt: string
): string {
  return template
    .replace(/\$(jira-issue|other-prompt)\b/g, (_, variable: string) =>
      variable === 'jira-issue' ? buildJiraIssuePrompt(issue) : otherPrompt.trim()
    )
    .trim()
}

const CUSTOM_TEMPLATE_KEY = 'orca.jira.copy-prompt-template.v1'
export function loadCustomJiraPromptTemplate(): string {
  try {
    return localStorage.getItem(CUSTOM_TEMPLATE_KEY) ?? '$jira-issue\n\n$other-prompt'
  } catch {
    return '$jira-issue\n\n$other-prompt'
  }
}
export function saveCustomJiraPromptTemplate(template: string): void {
  try {
    localStorage.setItem(CUSTOM_TEMPLATE_KEY, template)
  } catch {
    // Copying remains available when device storage is full.
  }
}
