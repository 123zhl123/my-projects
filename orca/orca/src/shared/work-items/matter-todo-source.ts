import type { MatterCollectionConfig, MatterSource } from './matter-collection-types'

export const MATTER_TODO_SOURCE_ID = 'dingtalk:todos'
export const MATTER_TODO_DEFAULTS_VERSION = 1

export function defaultMatterTodoSource(): MatterSource {
  return {
    id: MATTER_TODO_SOURCE_ID,
    name: '蚂蚁钉待办',
    kind: 'todo',
    scheduled: true,
    realtime: false
  }
}

export function migrateMatterTodoSourceDefaults(config: MatterCollectionConfig): {
  config: MatterCollectionConfig
  migrated: boolean
} {
  if ((config.todoSourceDefaultsVersion ?? 0) >= MATTER_TODO_DEFAULTS_VERSION) {
    return { config, migrated: false }
  }
  return {
    config: {
      ...config,
      todoSourceDefaultsVersion: MATTER_TODO_DEFAULTS_VERSION,
      sources: config.sources.some((source) => source.kind === 'todo')
        ? config.sources
        : [defaultMatterTodoSource(), ...config.sources]
    },
    migrated: true
  }
}

export type MatterTodo = {
  taskId: string
  subject: string
  description: string
  isDone: boolean
  dueAt?: number
  createdAt?: number
  modifiedAt?: number
  finishedAt?: number
  creator: string
  executors: string[]
  priority?: number
  url?: string
  original: Record<string, unknown>
}

export function formatMatterTodoTime(timestamp: number | undefined): string {
  return timestamp
    ? new Date(timestamp).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
    : '未设置'
}
