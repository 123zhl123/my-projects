import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import { isTrustedUIRenderer, sendToTrustedUIRenderer } from './ui'
import { openPathInDefaultApp } from '../external-editors/default-app-location-open'
import type { Store } from '../persistence/loading-store/store'
import type { CommitMessageAgentEnvironmentResolvers } from '../text-generation/execution/commit-message-agent-environment'
import { MatterCollectionService } from '../work-items/matter-collection-service'
import { dwsRecord, readCollectionDws } from '../work-items/matter-collection-dws'
import { copyMatterFileToDestination } from '../work-items/matter-collection-files'
import { inspectLinkedFile } from './shell/linked-file-inspection'
import type {
  MatterFileOpenResult,
  MatterFileSaveAsResult
} from '../../shared/work-items/matter-collection-types'

export function registerMatterCollectionHandlers(
  store: Store,
  environment?: CommitMessageAgentEnvironmentResolvers
): void {
  const service = new MatterCollectionService(
    store,
    () => sendToTrustedUIRenderer('matterCollection:changed', null),
    environment
  )
  const trusted = (event: Electron.IpcMainInvokeEvent): void => {
    if (!isTrustedUIRenderer(event.sender)) {
      throw new Error('事项收集仅支持本机工作台主窗口')
    }
  }
  ipcMain.handle('matterCollection:snapshot', (event) => {
    trusted(event)
    return service.snapshot()
  })
  ipcMain.handle('matterCollection:configure', (event, input: unknown) => {
    trusted(event)
    return service.configure(input)
  })
  ipcMain.handle('matterCollection:searchSources', (event, input: unknown) => {
    trusted(event)
    return service.searchSources(input)
  })
  ipcMain.handle('matterCollection:scan', (event) => {
    trusted(event)
    return service.scan()
  })
  ipcMain.handle('matterCollection:setEnabled', (event, enabled: unknown) => {
    trusted(event)
    if (typeof enabled !== 'boolean') {
      throw new Error('无效启用状态')
    }
    return service.setEnabled(enabled)
  })
  ipcMain.handle('matterCollection:update', (event, input: unknown) => {
    trusted(event)
    return service.update(input)
  })
  ipcMain.handle('matterCollection:reorganize', (event, input: unknown) => {
    trusted(event)
    return service.reorganize(input)
  })
  ipcMain.handle('matterCollection:suggestEdit', (event, input: unknown) => {
    trusted(event)
    return service.suggestEdit(input)
  })
  ipcMain.handle('matterCollection:loadMedia', (event, input: unknown) => {
    trusted(event)
    return service.loadMedia(input)
  })
  ipcMain.handle('matterCollection:getCachedFile', (event, input: unknown) => {
    trusted(event)
    return service.getCachedFile(input)
  })
  ipcMain.handle('matterCollection:downloadFile', (event, input: unknown) => {
    trusted(event)
    return service.downloadFile(input)
  })
  ipcMain.handle(
    'matterCollection:openFile',
    async (event, input: unknown): Promise<MatterFileOpenResult> => {
      trusted(event)
      const cached = await service.downloadFile(input)
      const action = await inspectLinkedFile(cached.localPath)
      if (action !== 'open') {
        shell.showItemInFolder(cached.localPath)
        return { status: 'revealed', localPath: cached.localPath }
      }
      const errorMessage = await openPathInDefaultApp(cached.localPath, undefined)
      if (errorMessage) {
        throw new Error(`无法打开文件：${errorMessage}`)
      }
      return { status: 'opened', localPath: cached.localPath }
    }
  )
  ipcMain.handle('matterCollection:revealFile', async (event, input: unknown) => {
    trusted(event)
    const cached = await service.downloadFile(input)
    shell.showItemInFolder(cached.localPath)
    return { localPath: cached.localPath }
  })
  ipcMain.handle(
    'matterCollection:saveFileAs',
    async (event, input: unknown): Promise<MatterFileSaveAsResult> => {
      trusted(event)
      const cached = await service.downloadFile(input)
      let defaultPath = cached.fileName
      try {
        defaultPath = join(app.getPath('downloads'), cached.fileName)
      } catch {
        // Fall back to the bare filename when OS downloads dir is unavailable.
      }
      const parentWindow = BrowserWindow.fromWebContents(event.sender) ?? undefined
      const result = parentWindow
        ? await dialog.showSaveDialog(parentWindow, { defaultPath })
        : await dialog.showSaveDialog({ defaultPath })
      if (result.canceled || !result.filePath) {
        return { canceled: true }
      }
      await copyMatterFileToDestination(cached.localPath, result.filePath)
      return { canceled: false, destinationPath: result.filePath }
    }
  )
  ipcMain.handle('matterCollection:account', async (event) => {
    trusted(event)
    const account = dwsRecord(await readCollectionDws('', ['auth', 'status']))
    if (
      !account.authenticated ||
      typeof account.corp_id !== 'string' ||
      typeof account.user_id !== 'string'
    ) {
      throw new Error('请先登录 DWS')
    }
    return {
      profile: `${account.corp_id}:${account.user_id}`,
      identity: `${String(account.user_name || '')}（工号 ${account.user_id}）`
    }
  })
  app.once('will-quit', () => service.stop())
  service.start()
}
