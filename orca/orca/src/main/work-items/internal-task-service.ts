import { runProcess } from '@orca/process-host'
import type { Repo } from '../../shared/repository/repo-types'
import { getRepoExecutionHostId } from '../../shared/execution-host/execution-host'
import {
  EVOBASE_DIMA_PROJECT,
  type InternalTask,
  type InternalTaskListRequest,
  type InternalTaskListResult
} from '../../shared/work-items/internal-task-types'
import {
  antcodeProjectPath,
  antcodeTask,
  dimaTask,
  record,
  rows,
  text
} from './internal-task-parsing'
import { runInternalTaskCli } from './internal-task-cli'
import { dimaTaskFilters } from './dima-task-query'

const PAGE_SIZE = 20

export function validateInternalTaskRequest(value: unknown): InternalTaskListRequest {
  const raw = record(value)
  if (raw.provider !== 'dima' && raw.provider !== 'antcode') {
    throw new Error('无效任务来源')
  }
  if (raw.role !== undefined && !['related', 'assigned', 'created'].includes(String(raw.role))) {
    throw new Error('无效需求筛选')
  }
  if (raw.kind !== undefined && raw.kind !== 'issue' && raw.kind !== 'pr') {
    throw new Error('无效工作项类型')
  }
  if (raw.includeClosed !== undefined && typeof raw.includeClosed !== 'boolean') {
    throw new Error('无效状态筛选')
  }
  if (
    raw.page !== undefined &&
    (typeof raw.page !== 'number' ||
      !Number.isSafeInteger(raw.page) ||
      raw.page < 1 ||
      raw.page > 10000)
  ) {
    throw new Error('无效页码')
  }
  if (
    raw.repoIds !== undefined &&
    (!Array.isArray(raw.repoIds) || raw.repoIds.some((id) => typeof id !== 'string'))
  ) {
    throw new Error('无效项目筛选')
  }
  return raw as InternalTaskListRequest
}

async function antcodeProjects(repos: Repo[]): Promise<InternalTaskListResult['projects']> {
  const local = repos.filter(
    (repo) => repo.kind !== 'folder' && getRepoExecutionHostId(repo) === 'local'
  )
  const resolved = await Promise.all(
    local.map(async (repo) => {
      const result = await runProcess({
        program: 'git',
        args: ['remote', 'get-url', 'origin'],
        cwd: repo.path,
        timeoutMs: 8000,
        maxOutputBytes: 8192
      })
      const path = result.code === 0 ? antcodeProjectPath(result.stdout) : null
      return path ? { repoId: repo.id, name: repo.displayName, path } : null
    })
  )
  return [
    ...new Map(resolved.filter((item) => item !== null).map((item) => [item.path, item])).values()
  ]
}

export async function listInternalTasks(
  request: InternalTaskListRequest,
  repos: Repo[]
): Promise<InternalTaskListResult> {
  const page = String(request.page ?? 1)
  if (request.provider === 'dima') {
    const user = record(await runInternalTaskCli('dima', ['auth', 'me', '-o', 'json']))
    const staffId = text(user.staffId)
    const role = request.role ?? 'related'
    const filters = dimaTaskFilters(user.staffId, role)
    const lists = await Promise.all(
      filters.map(async (filter) =>
        rows(
          await runInternalTaskCli('dima', [
            'req',
            'list',
            '-p',
            EVOBASE_DIMA_PROJECT.id,
            ...filter,
            ...(request.includeClosed ? ['--status-all'] : []),
            '--page',
            page,
            '--page-size',
            String(PAGE_SIZE),
            '-o',
            'json'
          ])
        )
      )
    )
    const items = lists
      .flat()
      .filter((row) => text(row.projectId) === EVOBASE_DIMA_PROJECT.id)
      .map(dimaTask)
    return {
      items: [...new Map(items.map((item) => [item.id, item])).values()],
      hasMore: lists.some((list) => list.length === PAGE_SIZE),
      errors: [],
      projects: [],
      account: text(user.showName) || text(user.displayName) || staffId
    }
  }
  const projects = await antcodeProjects(repos)
  const selected = projects.filter(
    (project) => !request.repoIds || request.repoIds.includes(project.repoId)
  )
  const kind = request.kind ?? 'pr'
  const results = await Promise.allSettled(
    selected.map(async (project) => {
      const list = rows(
        await runInternalTaskCli('antcode', [
          kind,
          'list',
          '-P',
          project.path,
          '--state',
          request.includeClosed ? 'all' : 'opened',
          '--order-by',
          'updated_at',
          '--sort',
          'DESC',
          '--page',
          page,
          '--limit',
          String(PAGE_SIZE),
          '--json'
        ])
      )
      return {
        items: list.map((row) => antcodeTask(row, project.repoId, project.path, kind)),
        hasMore: list.length === PAGE_SIZE
      }
    })
  )
  const items: InternalTask[] = []
  const errors: string[] = []
  let hasMore = false
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      items.push(...result.value.items)
      hasMore ||= result.value.hasMore
    } else {
      errors.push(
        `${selected[index].path}：${result.reason instanceof Error ? result.reason.message : '读取失败'}`
      )
    }
  })
  return { items, hasMore: hasMore && errors.length === 0, errors, projects }
}

export async function readInternalTask(task: InternalTask, repos: Repo[]): Promise<InternalTask> {
  if (!task || typeof task.id !== 'string' || !/^\d+$/.test(task.id)) {
    throw new Error('无效工作项 ID')
  }
  if (task.provider === 'dima') {
    if (!/^\d+$/.test(task.id)) {
      throw new Error('无效需求 ID')
    }
    const raw = record(await runInternalTaskCli('dima', ['req', 'get', task.id, '-o', 'json']))
    if (text(raw.projectId) !== EVOBASE_DIMA_PROJECT.id) {
      throw new Error('该需求不属于 EvoBase 项目')
    }
    return dimaTask(raw)
  }
  if (
    task.provider !== 'antcode' ||
    !/^\d+$/.test(task.id) ||
    !['pr', 'issue'].includes(task.type)
  ) {
    throw new Error('无效工作项')
  }
  const project = (await antcodeProjects(repos)).find((project) => project.repoId === task.repoId)
  if (!project) {
    throw new Error('该 AntCode 仓库已不在本机工作区项目中')
  }
  const args =
    task.type === 'pr' ? ['pr', 'show', task.id] : ['issue', 'show', '--issue-id', task.id]
  return antcodeTask(
    record(await runInternalTaskCli('antcode', [...args, '-P', project.path, '--json'])),
    project.repoId,
    project.path,
    task.type
  )
}
