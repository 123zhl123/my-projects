import { app, BrowserWindow, ipcMain } from 'electron'
import { join } from 'node:path'
import type { Store } from '../../persistence/loading-store/store'
import type {
  MessageMapNavigateAction,
  MessageMapWindowSnapshot
} from '../../../shared/bots/message-map-window'
import { getTrustedUIRendererWindow, isTrustedUIRenderer, sendToTrustedUIRenderer } from '../ui'
import { installPrivilegedWindowNavigationPolicy } from '../../window/security/privileged-window-navigation'
import {
  isOrcadSidecarLaunch,
  showWindowWithoutStealingFocus
} from '../../window/activation/foreground-activation-policy'
import {
  rectHasVisibleAreaOnAnyDisplay,
  type WindowRect
} from '../../window/presentation/window-bounds-validation'

let window: BrowserWindow | null = null
let activeKey: string | null = null
let activeTitle = ''
let snapshot: MessageMapWindowSnapshot | null = null
let bounds: WindowRect | null = null

function parseNavigateAction(value: unknown): MessageMapNavigateAction | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const record = value as Record<string, unknown>
  if (typeof record.key !== 'string' || record.key.length > 1024) {
    return null
  }
  if (record.kind === 'main-chat' || record.kind === 'refresh') {
    return { kind: record.kind, key: record.key }
  }
  if (
    record.kind === 'worker' &&
    typeof record.dispatchId === 'string' &&
    record.dispatchId.length > 0 &&
    record.dispatchId.length <= 256
  ) {
    return { kind: 'worker', key: record.key, dispatchId: record.dispatchId }
  }
  return null
}

export function registerMessageMapWindowHandlers(store: Store): void {
  for (const channel of [
    'messageMap:open',
    'messageMap:publish',
    'messageMap:request',
    'messageMap:earlier',
    'messageMap:navigate',
    'messageMap:close'
  ]) {
    ipcMain.removeHandler(channel)
  }
  ipcMain.handle('messageMap:open', (event, request: unknown) => {
    if (
      !isTrustedUIRenderer(event.sender) ||
      !request ||
      typeof request !== 'object' ||
      !('key' in request) ||
      typeof request.key !== 'string' ||
      !('title' in request) ||
      typeof request.title !== 'string' ||
      request.key.length > 1024 ||
      request.title.length > 1000
    ) {
      return
    }
    if (activeKey !== request.key) {
      snapshot = null
    }
    activeKey = request.key
    activeTitle = request.title
    const owner = getTrustedUIRendererWindow()
    // An explicit click in a visible desktop may open a companion after a background app launch.
    const presentation =
      owner?.isVisible() && owner.isFocused() && !isOrcadSidecarLaunch()
        ? { ...process.env, ORCA_BACKGROUND_LAUNCH: undefined }
        : process.env
    if (window && !window.isDestroyed()) {
      window.setTitle(`消息地图 · ${request.title}`)
      if (window.webContents.isCrashed()) {
        window.webContents.reload()
      }
      showWindowWithoutStealingFocus(window, presentation)
      sendToTrustedUIRenderer('messageMap:requested', null)
      return
    }
    const saved = bounds && rectHasVisibleAreaOnAnyDisplay(bounds, 200, 100) ? bounds : null
    const child = new BrowserWindow({
      width: saved?.width ?? 900,
      height: saved?.height ?? 680,
      ...(saved ? { x: saved.x, y: saved.y } : {}),
      minWidth: 400,
      minHeight: 300,
      frame: false,
      movable: true,
      resizable: true,
      alwaysOnTop: true,
      show: false,
      autoHideMenuBar: true,
      title: `消息地图 · ${request.title}`,
      backgroundColor: '#ffffff',
      webPreferences: {
        preload: join(__dirname, '../preload/message-map.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
        partition: 'orca-message-map-window'
      }
    })
    window = child
    installPrivilegedWindowNavigationPolicy(child.webContents)
    child.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) =>
      callback(false)
    )
    child.webContents.session.setPermissionCheckHandler(() => false)
    child.webContents.on('page-title-updated', (event) => event.preventDefault())
    child.webContents.on('dom-ready', () => {
      if (activeTitle) {
        child.setTitle(`消息地图 · ${activeTitle}`)
      }
      child.webContents.setZoomLevel(store.getUI().uiZoomLevel ?? 0)
    })
    child.webContents.on('before-input-event', (event, input) => {
      if (
        input.key.toLowerCase() === 'w' &&
        (process.platform === 'darwin' ? input.meta : input.control)
      ) {
        event.preventDefault()
      }
    })
    child.once('ready-to-show', () => showWindowWithoutStealingFocus(child, presentation))
    const closeWithOwner = () => {
      if (!child.isDestroyed()) {
        child.close()
      }
    }
    owner?.once('closed', closeWithOwner)
    child.on('move', () => {
      if (!child.isDestroyed()) {
        bounds = child.getBounds()
      }
    })
    child.on('resize', () => {
      if (!child.isDestroyed()) {
        bounds = child.getBounds()
      }
    })
    child.on('closed', () => {
      owner?.removeListener('closed', closeWithOwner)
      if (window !== child) {
        return
      }
      window = null
      const key = activeKey
      activeKey = null
      activeTitle = ''
      snapshot = null
      sendToTrustedUIRenderer('messageMap:closed', key)
    })
    if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
      void child.loadURL(`${process.env.ELECTRON_RENDERER_URL}/message-map.html`)
    } else {
      void child.loadFile(join(__dirname, '../renderer/message-map.html'))
    }
  })
  ipcMain.handle('messageMap:publish', (event, next: MessageMapWindowSnapshot) => {
    if (
      !isTrustedUIRenderer(event.sender) ||
      !next ||
      next.key !== activeKey ||
      !window ||
      window.isDestroyed()
    ) {
      return
    }
    snapshot = next
    if (next.title && next.title !== activeTitle) {
      activeTitle = next.title
      window.setTitle(`消息地图 · ${next.title}`)
    }
    window.webContents.send('messageMap:snapshot', next)
  })
  ipcMain.handle('messageMap:request', (event) => {
    if (!window || window.isDestroyed() || event.sender !== window.webContents) {
      return
    }
    if (snapshot) {
      event.sender.send('messageMap:snapshot', snapshot)
    }
    sendToTrustedUIRenderer('messageMap:requested', null)
  })
  ipcMain.handle('messageMap:earlier', (event, key: unknown) => {
    if (
      window &&
      !window.isDestroyed() &&
      event.sender === window.webContents &&
      key === activeKey
    ) {
      sendToTrustedUIRenderer('messageMap:earlierRequested', key)
    }
  })
  ipcMain.handle('messageMap:navigate', (event, rawAction: unknown) => {
    if (!window || window.isDestroyed() || event.sender !== window.webContents) {
      return
    }
    const action = parseNavigateAction(rawAction)
    if (!action || action.key !== activeKey) {
      return
    }
    sendToTrustedUIRenderer('messageMap:navigateRequested', action)
    if (action.kind === 'worker' || action.kind === 'main-chat') {
      const owner = getTrustedUIRendererWindow()
      if (owner && !owner.isDestroyed() && owner.isVisible()) {
        if (owner.isMinimized()) {
          owner.restore()
        }
        owner.focus()
      }
    }
  })
  ipcMain.handle('messageMap:close', (event) => {
    if (window && !window.isDestroyed() && event.sender === window.webContents) {
      window.close()
    }
  })
}
