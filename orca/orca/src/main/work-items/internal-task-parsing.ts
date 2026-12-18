import type { InternalTask } from '../../shared/work-items/internal-task-types'

export function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {}
}

export function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export function identifier(value: unknown): string {
  if (typeof value === 'string' && value.trim()) {
    return value.trim()
  }
  if (typeof value === 'number' && Number.isSafeInteger(value)) {
    return String(value)
  }
  throw new Error('平台返回了无效标识，无法安全读取工作项')
}

export function rows(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) {
    throw new Error('平台返回的工作项列表格式不正确')
  }
  return value.map(record)
}

export function antcodeProjectPath(remote: string): string | null {
  const matched = remote
    .trim()
    .match(
      /^(?:git@code\.alipay\.com:|https:\/\/code\.alipay\.com\/|ssh:\/\/git@code\.alipay\.com\/)([^?#\s]+)$/i
    )
  const path = matched?.[1]?.replace(/\.git$/, '').replace(/\/$/, '')
  return path &&
    /^[\w.-]+(?:\/[\w.-]+)+$/.test(path) &&
    path.split('/').every((part) => part !== '.' && part !== '..')
    ? path
    : null
}

function person(value: unknown): string {
  const user = record(value)
  return text(user.showName) || text(user.nickName) || text(user.name) || text(user.username)
}

export function dimaTask(raw: Record<string, unknown>): InternalTask {
  const id = identifier(raw.workItemId)
  return {
    provider: 'dima',
    id,
    identifier: id,
    number: 0,
    type: 'issue',
    title: text(raw.subject),
    url: `https://project.alipay.com/workItem?workItemId=${encodeURIComponent(id)}`,
    description: text(raw.content),
    status: text(raw.status),
    updatedAt: text(raw.gmtModified),
    assignees: Array.isArray(raw.processors) ? raw.processors.map(person).filter(Boolean) : [],
    creator: person(raw.creator),
    project: text(raw.project)
  }
}

export function antcodeTask(
  raw: Record<string, unknown>,
  repoId: string,
  projectPath: string,
  kind: 'issue' | 'pr'
): InternalTask {
  const id = identifier(raw.id)
  const number = Number(identifier(raw.iid))
  if (!Number.isSafeInteger(number) || number <= 0) {
    throw new Error('AntCode 返回了无效工作项编号')
  }
  return {
    provider: 'antcode',
    id,
    identifier: `${kind === 'pr' ? '!' : '#'}${number}`,
    number,
    type: kind,
    title: text(raw.title),
    url: `https://code.alipay.com/${projectPath}/${kind === 'pr' ? 'pull_requests' : 'issues'}/${number}`,
    description: text(raw.description),
    status: text(raw.state),
    updatedAt: text(raw.updated_at),
    assignees: Array.isArray(raw.assignees)
      ? raw.assignees.map(person).filter(Boolean)
      : [person(raw.assignee)].filter(Boolean),
    creator: person(raw.author),
    project: projectPath,
    projectPath,
    repoId
  }
}
