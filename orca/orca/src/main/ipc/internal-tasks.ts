import { ipcMain } from 'electron'
import { isTrustedUIRenderer } from './ui'
import type { Store } from '../persistence/loading-store/store'
import type { InternalTask } from '../../shared/work-items/internal-task-types'
import {
  listInternalTasks,
  readInternalTask,
  validateInternalTaskRequest
} from '../work-items/internal-task-service'

export function registerInternalTaskHandlers(store: Store): void {
  ipcMain.handle('internalTasks:list', (event, request: unknown) => {
    if (!isTrustedUIRenderer(event.sender)) {
      throw new Error('任务查询仅支持工作台主窗口')
    }
    return listInternalTasks(validateInternalTaskRequest(request), store.getRepos())
  })
  ipcMain.handle('internalTasks:detail', (event, task: InternalTask) => {
    if (!isTrustedUIRenderer(event.sender)) {
      throw new Error('任务查询仅支持工作台主窗口')
    }
    return readInternalTask(task, store.getRepos())
  })
}
