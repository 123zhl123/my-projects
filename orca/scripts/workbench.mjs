import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { resolveMacSigningIdentity } = require('./signing.cjs')

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const actions = {
  install: ['install', '--frozen-lockfile'],
  dev: ['run', 'dev'],
  build: ['run', 'workbench:build'],
  start: ['run', 'start'],
  check: ['exec', 'node', '../scripts/check-workbench.mjs'],
  exec: ['exec'],
  run: ['run']
}

export const INHERITED_PARENT_SESSION_ENV_KEYS = [
  'ELECTRON_FORCE_IS_PACKAGED',
  'ELECTRON_NO_ASAR',
  'ELECTRON_RUN_AS_NODE',
  'ORCA_AGENT_SESSION_ID',
  'ORCA_AGENT_SESSION_SPAWN_TOKEN',
  'ORCA_AGENT_SESSION_TOOL_TOKEN',
  'ORCA_APP_VERSION',
  'ORCA_BOT_TOOLS_TOKEN',
  'ORCA_CHAT_SCRATCH_DIR',
  'ORCA_CLI_BIN_DIR',
  'ORCA_CLI_COMMAND',
  'ORCA_DAEMON_SOCKET',
  'ORCA_DAEMON_TOKEN',
  'ORCA_DATA_DIR',
  'ORCA_DEV_BRANCH',
  'ORCA_DEV_DOCK_TITLE',
  'ORCA_DEV_INSTANCE_KEY',
  'ORCA_DEV_INSTANCE_LABEL',
  'ORCA_DEV_REPO_ROOT',
  'ORCA_DEV_USER_DATA_PATH',
  'ORCA_DEV_WORKTREE_NAME',
  'ORCA_DISPATCH_CAPABILITY',
  'ORCA_DISPATCH_ID',
  'ORCA_ENVIRONMENT',
  'ORCA_PAIRING_CODE',
  'ORCA_PANE_KEY',
  'ORCA_PROVIDER_TREE',
  'ORCA_REMOTE_PAIRING',
  'ORCA_RUN_ID',
  'ORCA_RUNTIME_ID',
  'ORCA_STRUCTURED_SESSION',
  'ORCA_TASK_ID',
  'ORCA_TERMINAL_HANDLE',
  'ORCA_USER_DATA_PATH',
  'ORCA_WORKTREE_ID',
  'ORCA_WSL_HOSTS_GATE_STATE'
]

export function expandUserPath(rawPath, home = homedir()) {
  const trimmed = String(rawPath ?? '').trim()
  if (!trimmed) return ''
  if (trimmed === '~') return home
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return join(home, trimmed.slice(2))
  }
  return trimmed
}

export function canonicalizePath(targetPath) {
  const absolute = resolve(targetPath)
  const suffixParts = []
  let current = absolute
  while (true) {
    if (existsSync(current)) {
      let real = current
      try {
        real = realpathSync(current)
      } catch {
        real = current
      }
      return suffixParts.length ? resolve(real, ...suffixParts.reverse()) : real
    }
    const parent = dirname(current)
    if (parent === current) return absolute
    const name = current.slice(parent.length).replace(/^[/\\]+/, '')
    if (name) suffixParts.push(name)
    current = parent
  }
}

function normalizeForComparison(filePath, platform = process.platform) {
  const canonical = canonicalizePath(filePath)
  return platform === 'darwin' || platform === 'win32' ? canonical.toLowerCase() : canonical
}

function isInsidePath(parentPath, childPath, platform = process.platform) {
  const parentNorm = normalizeForComparison(parentPath, platform)
  const childNorm = normalizeForComparison(childPath, platform)
  const rel = relative(parentNorm, childNorm)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

export function pathsOverlap(pathA, pathB, platform = process.platform) {
  return isInsidePath(pathA, pathB, platform) || isInsidePath(pathB, pathA, platform)
}

export function defaultProdDataDir(env = process.env, platform = process.platform, home = homedir()) {
  const base =
    platform === 'darwin'
      ? join(home, 'Library', 'Application Support')
      : platform === 'win32'
        ? (env.APPDATA || join(home, 'AppData', 'Roaming'))
        : (env.XDG_CONFIG_HOME || join(home, '.config'))
  return resolve(base, 'CodexExpressionClient')
}

function resolveSeedSourceRoots(rawSource, home = homedir()) {
  const expanded = expandUserPath(rawSource, home)
  if (!expanded) return []
  const resolved = resolve(expanded)
  const orcaChild = resolve(resolved, 'orca')
  if (existsSync(resolve(orcaChild, 'orca-profile-index.json')) || existsSync(resolve(orcaChild, 'profiles'))) {
    return [resolved, orcaChild]
  }
  if (existsSync(resolve(resolved, 'orca-profile-index.json')) || existsSync(resolve(resolved, 'profiles'))) {
    return [dirname(resolved), resolved]
  }
  return [resolved, orcaChild]
}

export function resolveDevDataDir({
  repoRoot = root,
  env = process.env,
  platform = process.platform,
  home = homedir()
} = {}) {
  const defaultFallback = resolve(repoRoot, 'build', 'dev-state')
  const prodDir = defaultProdDataDir(env, platform, home)
  const prodOrcaDir = resolve(prodDir, 'orca')
  const fallbackRaw = expandUserPath(env.CODEX_WORKBENCH_DEV_DEFAULT_DATA_DIR, home)
  const fallbackCandidate = fallbackRaw ? resolve(fallbackRaw) : defaultFallback
  const fallbackDir =
    pathsOverlap(fallbackCandidate, prodDir, platform) || pathsOverlap(fallbackCandidate, prodOrcaDir, platform)
      ? defaultFallback
      : fallbackCandidate

  const requestedRaw = expandUserPath(env.CODEX_WORKBENCH_DATA_DIR, home)
  if (!requestedRaw) {
    return {
      devDataDir: fallbackDir,
      fellBackFrom: null,
      reason: null,
      notice: null
    }
  }

  const requestedDir = resolve(requestedRaw)
  if (pathsOverlap(requestedDir, prodDir, platform) || pathsOverlap(requestedDir, prodOrcaDir, platform)) {
    return {
      devDataDir: fallbackDir,
      fellBackFrom: requestedDir,
      reason: 'prod-overlap',
      notice: `[dev-seed] 检测到继承的正式工作台数据目录 (${requestedDir})，已自动隔离切换到 ${fallbackDir}`
    }
  }

  const seedSourceRoots = resolveSeedSourceRoots(env.CODEX_WORKBENCH_DEV_SEED_SOURCE, home)
  if (seedSourceRoots.some((srcRoot) => pathsOverlap(requestedDir, srcRoot, platform))) {
    return {
      devDataDir: fallbackDir,
      fellBackFrom: requestedDir,
      reason: 'seed-source-overlap',
      notice: `[dev-seed] 检测到目标目录 (${requestedDir}) 与快照源目录重叠，已自动隔离切换到 ${fallbackDir}`
    }
  }

  return {
    devDataDir: requestedDir,
    fellBackFrom: null,
    reason: null,
    notice: null
  }
}

export function buildSanitizedChildEnv(baseEnv = process.env, { development = false, checking = false } = {}) {
  const childEnv = { ...baseEnv }
  if (development || checking) {
    // Drop parent packaged-workbench session variables so dev/check never collide with the live production runtime.
    for (const key of INHERITED_PARENT_SESSION_ENV_KEYS) {
      delete childEnv[key]
    }
    delete childEnv.CODEX_WORKBENCH_DATA_DIR
  }
  return childEnv
}

function main() {
  const action = process.argv[2] ?? 'dev'
  if (!(action in actions)) throw new Error(`Unknown workbench action: ${action}`)
  const development = action === 'dev' || action === 'start'
  const checking = action === 'check' || (action === 'exec' && process.argv[3] === 'vitest')
  const toolchain = resolve(root, 'build', 'toolchain')
  let taskPath = process.env.PATH ?? ''
  if (process.platform === 'darwin' && existsSync('/Library/Developer/CommandLineTools/usr/include/swift/bridging.modulemap')) {
    mkdirSync(resolve(toolchain, 'bin'), { recursive: true })
    const empty = resolve(toolchain, 'empty.modulemap')
    const overlay = resolve(toolchain, 'module-map-overlay.json')
    writeFileSync(empty, '')
    writeFileSync(overlay, JSON.stringify({ version: 0, roots: [{ type: 'file', name: '/Library/Developer/CommandLineTools/usr/include/swift/module.modulemap', 'external-contents': empty }] }))
    writeFileSync(resolve(toolchain, 'bin', 'swiftc'), `#!/usr/bin/env python3\nimport os,sys\nos.execv('/usr/bin/swiftc', ['swiftc', '-vfsoverlay', ${JSON.stringify(overlay)}, *sys.argv[1:]])\n`, { mode: 0o755 })
    const packagePath = resolve(root, 'orca/native/computer-use-macos')
    const nativeBuilder = resolve(root, 'scripts/build_computer_native.py')
    writeFileSync(resolve(toolchain, 'bin', 'swift'), `#!/usr/bin/env python3\nimport os,sys,pathlib\na=sys.argv[1:]\nif a[:1]==['build'] and '--package-path' in a and str(pathlib.Path(a[a.index('--package-path')+1]).resolve())==${JSON.stringify(packagePath)}:\n os.execv(sys.executable,[sys.executable,${JSON.stringify(nativeBuilder)},*a])\nos.execv('/usr/bin/swift',['swift',*a])\n`, { mode: 0o755 })
    taskPath = `${resolve(toolchain, 'bin')}:${taskPath}`
  }
  const signing = process.platform === 'darwin' ? resolveMacSigningIdentity() : { identity: null }
  const childEnv = buildSanitizedChildEnv(process.env, { development, checking })
  const devDataResolution = development ? resolveDevDataDir({ repoRoot: root, env: process.env }) : null
  const devDataDir = devDataResolution?.devDataDir ?? null
  const checkDataDir = checking ? resolve(root, 'build', 'check-state') : null
  const isHelpOrVersion = process.argv.slice(3).some((arg) => arg === '--help' || arg === '-h' || arg === '--version')
  const devSeedFlag = (childEnv.CODEX_WORKBENCH_DEV_SEED ?? '1').trim().toLowerCase()
  const devSeedDisabled = ['0', 'false', 'off', 'no'].includes(devSeedFlag)
  if (devDataResolution?.notice && !isHelpOrVersion) {
    console.log(devDataResolution.notice)
  }
  if (devDataDir && !isHelpOrVersion) {
    if (devSeedDisabled) {
      console.log('[dev-seed] CODEX_WORKBENCH_DEV_SEED=0，跳过快照同步，以空白隔离模式启动')
    } else {
      const seed = spawnSync(
        process.platform === 'win32' ? 'python' : 'python3',
        [resolve(root, 'scripts/seed_dev_state.py'), '--target', devDataDir],
        { cwd: root, stdio: 'inherit', env: childEnv }
      )
      if (seed.error) throw seed.error
      if (seed.status !== 0) process.exit(seed.status ?? 1)
    }
  }
  const resolvedSignIdentity = process.env.ORCA_COMPUTER_MACOS_SIGN_IDENTITY ?? signing.identity ?? '-'
  const result = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', [
    'exec', '--yes', '--package=node@24', '--package=pnpm@12.18.0', '--',
    'pnpm', ...actions[action], ...process.argv.slice(3)
  ], {
    cwd: resolve(root, 'orca'),
    stdio: 'inherit',
    env: {
      ...childEnv,
      HUSKY: '0',
      CODEX_WORKBENCH: '1',
      ...(devDataDir
        ? {
            CODEX_WORKBENCH_DATA_DIR: devDataDir,
            ORCA_DEV_USER_DATA_PATH: resolve(devDataDir, 'orca')
          }
        : {}),
      ...(checkDataDir
        ? {
            CODEX_WORKBENCH_DATA_DIR: checkDataDir,
            ORCA_DEV_USER_DATA_PATH: resolve(checkDataDir, 'orca'),
            ORCA_BACKGROUND_LAUNCH: '1'
          }
        : {}),
      ...(signing.identity && !signing.isAdhoc && !childEnv.CODEX_WORKBENCH_SIGN_IDENTITY
        ? { CODEX_WORKBENCH_SIGN_IDENTITY: signing.identity }
        : {}),
      ORCA_COMPUTER_MACOS_SIGN_IDENTITY: resolvedSignIdentity,
      PATH: taskPath,
      ORCA_PNPM_GLOBAL_VIRTUAL_STORE: process.env.ORCA_PNPM_GLOBAL_VIRTUAL_STORE ?? '1'
    }
  })
  if (result.error) throw result.error
  if (result.status === 0 && action === 'build' && process.platform === 'darwin') {
    const installed = spawnSync('python3', [resolve(root, 'scripts/install_app.py')], {
      cwd: root,
      stdio: 'inherit',
      env: process.env
    })
    if (installed.error) throw installed.error
    process.exit(installed.status ?? 1)
  }
  process.exit(result.status ?? 1)
}

if (process.argv[1] && canonicalizePath(process.argv[1]) === canonicalizePath(fileURLToPath(import.meta.url))) {
  main()
}
