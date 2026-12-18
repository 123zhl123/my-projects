import type { BrowserWindow } from 'electron'

export function createMacAppActivationHandler(options: {
  getWindow: () => BrowserWindow | null
  requestActivation: () => void
}): () => void {
  return () => {
    const window = options.getWindow()
    // Leave visible windows to AppKit's Space transition; hidden/minimized windows need an explicit reveal.
    if (!window || window.isDestroyed() || !window.isVisible() || window.isMinimized()) {
      options.requestActivation()
    }
  }
}
