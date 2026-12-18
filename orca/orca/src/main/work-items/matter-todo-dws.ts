import { dwsRecord } from './matter-collection-dws'
import type { MatterTodo } from '../../shared/work-items/matter-todo-source'

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function matterTodoTaskId(value: unknown): string {
  const id = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : text(value)
  if (!id || id.length > 1024) {
    throw new Error('DWS 待办缺少有效 taskId')
  }
  return id
}

function timestamp(value: unknown): number | undefined {
  const parsed = typeof value === 'number' ? value : Number(text(value))
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed < 8640000000000000
    ? parsed
    : undefined
}

function person(value: unknown): string {
  const row = dwsRecord(value)
  return (
    text(row.nick) ||
    text(row.name) ||
    text(row.userId) ||
    (typeof row.userId === 'number' ? String(row.userId) : '')
  )
}

export function parseMatterTodo(value: unknown): MatterTodo {
  const wrapper = dwsRecord(value)
  const raw = dwsRecord(wrapper.todoDetailModel ?? value)
  const subject = text(raw.subject)
  if (!subject || typeof raw.isDone !== 'boolean') {
    throw new Error('DWS 待办详情缺少标题或完成状态')
  }
  const urls = dwsRecord(raw.detailUrl)
  const candidate = text(urls.pcUrl) || text(urls.appUrl)
  let url: string | undefined
  try {
    const outer = new URL(candidate)
    const parsed =
      outer.protocol === 'dingtalk:' &&
      outer.hostname === 'dingtalkclient' &&
      outer.pathname === '/page/link'
        ? new URL(outer.searchParams.get('url') ?? '')
        : outer
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'dingtalk.com' || parsed.hostname.endsWith('.dingtalk.com'))
    ) {
      url = parsed.href
    }
  } catch {
    // Some old tasks have no jump URL.
  }
  return {
    taskId: matterTodoTaskId(raw.taskId),
    subject,
    description: text(raw.description),
    isDone: raw.isDone,
    dueAt: timestamp(raw.dueTime),
    createdAt: timestamp(raw.createdTime),
    modifiedAt: timestamp(raw.modifiedTime),
    finishedAt: timestamp(raw.finishTime),
    creator: person(raw.creatorInfo) || text(raw.creatorId),
    executors: Array.isArray(raw.executorInfos)
      ? raw.executorInfos.map(person).filter(Boolean)
      : Array.isArray(raw.executorIds)
        ? raw.executorIds.map(matterTodoTaskId)
        : [],
    priority: typeof raw.priority === 'number' ? raw.priority : undefined,
    ...(url ? { url } : {}),
    original: raw
  }
}

export function parseMatterTodoPage(value: unknown): { taskIds: string[]; hasMore: boolean } {
  const raw = dwsRecord(value)
  if (!Array.isArray(raw.todoCards) || typeof raw.hasMore !== 'boolean') {
    throw new Error('DWS 待办列表或分页标记无法识别')
  }
  return {
    taskIds: raw.todoCards.map((card) => matterTodoTaskId(dwsRecord(card).taskId)),
    hasMore: raw.hasMore
  }
}
