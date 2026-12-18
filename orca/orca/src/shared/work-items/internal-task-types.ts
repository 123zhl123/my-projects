export type InternalTaskProvider = 'dima' | 'antcode'
export type WorkbenchTaskSource = InternalTaskProvider | 'external' | 'collection'
export type InternalTaskRole = 'related' | 'assigned' | 'created'

export const EVOBASE_DIMA_PROJECT = {
  id: 'P26001025734',
  name: '知识工程 - EvoBase'
} as const

export type InternalTask = {
  provider: InternalTaskProvider
  id: string
  identifier: string
  number: number
  type: 'issue' | 'pr'
  title: string
  url: string
  description: string
  status: string
  updatedAt: string
  assignees: string[]
  creator: string
  project: string
  repoId?: string
  projectPath?: string
}

export type InternalTaskListRequest = {
  provider: InternalTaskProvider
  role?: InternalTaskRole
  kind?: 'issue' | 'pr'
  includeClosed?: boolean
  page?: number
  repoIds?: string[]
}

export type InternalTaskListResult = {
  items: InternalTask[]
  hasMore: boolean
  errors: string[]
  projects: { repoId: string; name: string; path: string }[]
  account?: string
}

export type InternalTasksApi = {
  list: (request: InternalTaskListRequest) => Promise<InternalTaskListResult>
  detail: (task: InternalTask) => Promise<InternalTask>
}
