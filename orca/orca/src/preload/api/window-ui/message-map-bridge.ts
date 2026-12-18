import { ipcRenderer } from 'electron'
import type {
  MessageMapMainApi,
  MessageMapNavigateAction
} from '../../../shared/bots/message-map-window'

export const messageMapApi: MessageMapMainApi = {
  open: (request) => ipcRenderer.invoke('messageMap:open', request),
  publish: (snapshot) => ipcRenderer.invoke('messageMap:publish', snapshot),
  onRequested: (callback) => {
    const listener = () => callback()
    ipcRenderer.on('messageMap:requested', listener)
    return () => ipcRenderer.removeListener('messageMap:requested', listener)
  },
  onEarlier: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, key: string) => callback(key)
    ipcRenderer.on('messageMap:earlierRequested', listener)
    return () => ipcRenderer.removeListener('messageMap:earlierRequested', listener)
  },
  onNavigate: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, action: MessageMapNavigateAction) =>
      callback(action)
    ipcRenderer.on('messageMap:navigateRequested', listener)
    return () => ipcRenderer.removeListener('messageMap:navigateRequested', listener)
  },
  onClosed: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, key: string) => callback(key)
    ipcRenderer.on('messageMap:closed', listener)
    return () => ipcRenderer.removeListener('messageMap:closed', listener)
  }
}
