import { selectWorkbenchMacosKeychain } from '../../src/workbench/macos-keychain-policy'

/** Run before shared chunks: their module initializers may already use OSCrypt. */
export function createWorkbenchKeychainBanner(): string {
  return `
;(() => {
  if (process.platform !== 'darwin') return
  const { app } = require('electron')
  const override = process.env.CODEX_WORKBENCH_KEYCHAIN
  let signature = ''
  if (app.isPackaged && (!override?.trim() || override.trim() === 'auto')) {
    const result = require('node:child_process').spawnSync('/usr/bin/codesign', ['-dv', '--verbose=4', process.execPath], {
      encoding: 'utf8', timeout: 2000, stdio: ['ignore', 'pipe', 'pipe']
    })
    if (result.status !== 0) throw new Error('Cannot inspect macOS bundle signature; set CODEX_WORKBENCH_KEYCHAIN=mock or system explicitly before launch')
    signature = result.stderr + '\\n' + result.stdout
  }
  const selectMode = ${selectWorkbenchMacosKeychain.toString()}
  const mode = selectMode(override, signature)
  if (mode === 'mock') {
    app.commandLine.appendSwitch('use-mock-keychain')
  } else if (override?.trim() === 'system') {
    app.commandLine.removeSwitch('use-mock-keychain')
  }
})();
`
}
