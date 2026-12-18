import { createHash } from 'node:crypto'
import type { CollectedMatter } from '../../shared/work-items/matter-collection-types'
import {
  formatMatterTodoTime,
  MATTER_TODO_SOURCE_ID,
  type MatterTodo
} from '../../shared/work-items/matter-todo-source'

export function matterTodoId(profile: string, taskId: string): string {
  return `dingtalk-todo:${createHash('sha256')
    .update(JSON.stringify([profile, taskId]))
    .digest('hex')}`
}

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stableValue)
  }
  return value && typeof value === 'object'
    ? Object.fromEntries(
        Object.entries(value)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, entry]) => [key, stableValue(entry)])
      )
    : value
}

function title(todo: MatterTodo): string {
  return todo.subject.split(/\r?\n/)[0].slice(0, 120)
}

export function matterTodoContent(todo: MatterTodo): string {
  return [
    '### 待办说明',
    todo.subject,
    ...(todo.description ? [todo.description] : []),
    '### 待办信息',
    `- 状态：${todo.isDone ? '已完成' : '未完成'}`,
    `- 截止时间：${formatMatterTodoTime(todo.dueAt)}`,
    `- 创建人：${todo.creator || '未提供'}`,
    `- 执行人：${todo.executors.join('、') || '未提供'}`,
    ...(todo.priority
      ? [
          `- 优先级：${{ 10: '低', 20: '普通', 30: '较高', 40: '紧急' }[todo.priority] ?? todo.priority}`
        ]
      : []),
    `- 待办 ID：${todo.taskId}`,
    ...(todo.createdAt ? [`- 创建时间：${formatMatterTodoTime(todo.createdAt)}`] : []),
    ...(todo.modifiedAt ? [`- 更新时间：${formatMatterTodoTime(todo.modifiedAt)}`] : []),
    ...(todo.url ? [`- 原始待办：${todo.url}`] : [])
  ].join('\n\n')
}

export function applyMatterTodo(
  profile: string,
  todo: MatterTodo,
  existing?: CollectedMatter,
  now = Date.now()
): CollectedMatter | undefined {
  if (existing?.deletedAt || (!existing && todo.isDone)) {
    return undefined
  }
  if (
    existing?.todo &&
    JSON.stringify(stableValue(existing.todo)) === JSON.stringify(stableValue(todo))
  ) {
    return undefined
  }
  const item: CollectedMatter = existing
    ? structuredClone(existing)
    : {
        id: matterTodoId(profile, todo.taskId),
        category: 'followup',
        title: title(todo),
        content: matterTodoContent(todo),
        status: 'pending',
        sources: [],
        revision: 0,
        createdAt: now,
        updatedAt: now
      }
  if (existing?.todo) {
    if (existing.title === title(existing.todo)) {
      item.title = title(todo)
    }
    if (existing.content === matterTodoContent(existing.todo)) {
      item.content = matterTodoContent(todo)
    }
  }
  item.todo = todo
  item.sources = [
    {
      sourceKind: 'todo',
      key: item.id,
      conversationId: MATTER_TODO_SOURCE_ID,
      conversationName: '蚂蚁钉待办',
      messageId: todo.taskId,
      senderName: todo.creator || '蚂蚁钉',
      sentAt: todo.modifiedAt ?? todo.createdAt ?? existing?.sources[0]?.sentAt ?? now,
      excerpt: JSON.stringify(todo.original, null, 2),
      ...(todo.url ? { url: todo.url } : {})
    }
  ]
  item.revision++
  item.updatedAt = now
  return item
}
