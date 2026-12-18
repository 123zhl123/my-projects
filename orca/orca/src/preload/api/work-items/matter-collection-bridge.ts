import { ipcRenderer } from 'electron'
import type { MatterCollectionApi } from '../../../shared/work-items/matter-collection-types'

export const matterCollectionApi: MatterCollectionApi = {
  snapshot: () => ipcRenderer.invoke('matterCollection:snapshot'),
  account: () => ipcRenderer.invoke('matterCollection:account'),
  configure: (config) => ipcRenderer.invoke('matterCollection:configure', config),
  searchSources: (kind, query) =>
    ipcRenderer.invoke('matterCollection:searchSources', { kind, query }),
  scan: () => ipcRenderer.invoke('matterCollection:scan'),
  setEnabled: (enabled) => ipcRenderer.invoke('matterCollection:setEnabled', enabled),
  update: (input) => ipcRenderer.invoke('matterCollection:update', input),
  reorganize: (input) => ipcRenderer.invoke('matterCollection:reorganize', input),
  suggestEdit: (input) => ipcRenderer.invoke('matterCollection:suggestEdit', input),
  loadMedia: (input) => ipcRenderer.invoke('matterCollection:loadMedia', input),
  getCachedFile: (input) => ipcRenderer.invoke('matterCollection:getCachedFile', input),
  downloadFile: (input) => ipcRenderer.invoke('matterCollection:downloadFile', input),
  openFile: (input) => ipcRenderer.invoke('matterCollection:openFile', input),
  revealFile: (input) => ipcRenderer.invoke('matterCollection:revealFile', input),
  saveFileAs: (input) => ipcRenderer.invoke('matterCollection:saveFileAs', input),
  onChanged: (callback) => {
    const listener = (): void => callback()
    ipcRenderer.on('matterCollection:changed', listener)
    return () => ipcRenderer.removeListener('matterCollection:changed', listener)
  }
}
