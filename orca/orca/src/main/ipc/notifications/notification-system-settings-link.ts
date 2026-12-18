import { shell } from 'electron'
import { readBundleIdentifierFromExecutablePath } from '../../window/desktop-integration/macos-press-and-hold-default'
import { WORKBENCH_BUNDLE_ID } from '../../../shared/workbench/branding'

const MACOS_NOTIFICATION_SETTINGS_URL =
  'x-apple.systempreferences:com.apple.Notifications-Settings.extension'

function getMacNotificationSettingsUrl(): string {
  const bundleId = readBundleIdentifierFromExecutablePath(process.execPath) ?? WORKBENCH_BUNDLE_ID
  return `${MACOS_NOTIFICATION_SETTINGS_URL}?id=${encodeURIComponent(bundleId)}`
}

export function openNotificationSystemSettings(): void {
  if (process.platform === 'darwin') {
    void shell.openExternal(getMacNotificationSettingsUrl())
  } else if (process.platform === 'win32') {
    void shell.openExternal('ms-settings:notifications')
  }
}
