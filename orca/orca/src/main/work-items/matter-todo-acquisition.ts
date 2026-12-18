import type { MatterCollectionStore } from './matter-collection-store'
import { readCollectionDws } from './matter-collection-dws'
import { parseMatterTodo, parseMatterTodoPage } from './matter-todo-dws'

export async function collectMatterTodos(
  profile: string,
  database: MatterCollectionStore,
  signal: AbortSignal
): Promise<void> {
  const existing = database.items(profile).filter((item) => item.todo)
  const deleted = new Set(
    existing.filter((item) => item.deletedAt).map((item) => item.todo!.taskId)
  )
  const ids = new Set(existing.filter((item) => !item.deletedAt).map((item) => item.todo!.taskId))
  let complete = false
  const seenPages = new Set<string>()
  for (let page = 1; page <= 100; page++) {
    signal.throwIfAborted()
    const result = parseMatterTodoPage(
      await readCollectionDws(
        profile,
        [
          'todo',
          'task',
          'list',
          '--status',
          'false',
          '--role-types',
          'executor',
          '--size',
          '20',
          '--page',
          String(page)
        ],
        signal
      )
    )
    const key = JSON.stringify(result.taskIds)
    if (result.hasMore && (!result.taskIds.length || seenPages.has(key))) {
      throw new Error('DWS 待办翻页没有推进，请重试')
    }
    seenPages.add(key)
    result.taskIds.forEach((id) => ids.add(id))
    if (!result.hasMore) {
      complete = true
      break
    }
  }
  if (!complete) {
    throw new Error('待办列表超过本轮读取上限，未标记读取成功')
  }
  const failures: string[] = []
  for (const id of ids) {
    signal.throwIfAborted()
    if (deleted.has(id)) {
      continue
    }
    try {
      const todo = parseMatterTodo(
        await readCollectionDws(profile, ['todo', 'task', 'get', '--task-id', id], signal)
      )
      if (todo.taskId !== id) {
        throw new Error('DWS 待办详情与请求 ID 不匹配')
      }
      database.syncTodo(profile, todo)
    } catch (error) {
      signal.throwIfAborted()
      failures.push(`${id}：${error instanceof Error ? error.message : '读取失败'}`)
    }
  }
  if (failures.length) {
    throw new Error(`部分待办读取失败：${failures.slice(0, 5).join('；')}`)
  }
}
