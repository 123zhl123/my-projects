import { contextBridge, ipcRenderer } from 'electron'
import type {
  MessageMapWindowApi,
  MessageMapWindowSnapshot
} from '../shared/bots/message-map-window'

const api: MessageMapWindowApi = {
  request: () => ipcRenderer.invoke('messageMap:request'),
  earlier: (key) => ipcRenderer.invoke('messageMap:earlier', key),
  navigate: (action) => ipcRenderer.invoke('messageMap:navigate', action),
  close: () => ipcRenderer.invoke('messageMap:close'),
  onSnapshot: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, snapshot: MessageMapWindowSnapshot) =>
      callback(snapshot)
    ipcRenderer.on('messageMap:snapshot', listener)
    return () => ipcRenderer.removeListener('messageMap:snapshot', listener)
  }
}
contextBridge.exposeInMainWorld('messageMapWindow', api)
