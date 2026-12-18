import { ipcRenderer } from 'electron'
import type { InternalTasksApi } from '../../../shared/work-items/internal-task-types'

export const internalTasksApi: InternalTasksApi = {
  list: (request) => ipcRenderer.invoke('internalTasks:list', request),
  detail: (task) => ipcRenderer.invoke('internalTasks:detail', task)
}
