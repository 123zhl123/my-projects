const upstream = require('./electron-builder.config.cjs')
const { dirname, join, resolve } = require('node:path')
const { resolveMacSigningIdentity } = require(resolve(__dirname, '../../scripts/signing.cjs'))

const signing = resolveMacSigningIdentity()
if (signing.isAdhoc && process.platform === 'darwin') {
  console.warn(
    '[workbench-signing] 未检测到有效的本机代码签名证书，本次回退为 ad-hoc 签名（-）；运行 `npm run signing:setup` 一次后即可避免重复 Keychain 密码弹窗。'
  )
}

module.exports = {
  ...upstream,
  appId: 'local.codex.expression-client',
  productName: 'Orca',
  electronDist: join(dirname(require.resolve('electron/package.json')), 'dist'),
  directories: { ...upstream.directories, output: '../build/package.noindex' },
  publish: null,
  mac: {
    ...upstream.mac,
    identity: signing.identity ?? '-',
    extendInfo: {
      ...upstream.mac.extendInfo,
      CFBundleName: 'Orca',
      CFBundleDisplayName: 'Orca'
    },
    artifactName: 'codex-workbench-${arch}.${ext}'
  }
}
