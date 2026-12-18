#!/usr/bin/env node
/**
 * Incrementally update app.asar and app.asar.unpacked inside a staged CodexWorkbench.app
 * using the freshly compiled files from orca/out, while preserving all native helpers,
 * Electron frameworks, node_modules, and untouched assets.
 */
import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  cpSync,
  createReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(scriptDir, '..')
const orcaRoot = resolve(repoRoot, 'orca')
const require = createRequire(join(orcaRoot, 'package.json'))

const asar = require('@electron/asar')
const asarRequire = createRequire(require.resolve('@electron/asar/package.json'))
const minimatchModule = asarRequire('minimatch')
const minimatch = typeof minimatchModule === 'function' ? minimatchModule : minimatchModule.minimatch
const builderConfig = require('./config/electron-builder.config.cjs')
const { writeMacBuildCompatibility } = require('./config/scripts/desktop-distribution/macos/mac-build-compatibility.cjs')
const { verifySkillsCliRuntime } = require('./config/scripts/runtime-verification/skills-cli/verify-skills-cli-runtime.cjs')

function parseArgs(argv) {
  const args = { scope: 'all', resourcesDir: null, skipVerify: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--resources-dir') {
      args.resourcesDir = resolve(argv[++i])
    } else if (arg === '--scope') {
      args.scope = argv[++i]
    } else if (arg === '--skip-verify') {
      args.skipVerify = true
    } else {
      throw new Error(`未知参数: ${arg}`)
    }
  }
  if (!args.resourcesDir) {
    throw new Error('缺少必需参数 --resources-dir <path/to/Contents/Resources>')
  }
  if (!['all', 'renderer', 'main', 'cli'].includes(args.scope)) {
    throw new Error(`不支持的 --scope: ${args.scope}（支持 all|renderer|main|cli）`)
  }
  return args
}

function shouldIncludeOutFile(relPosix) {
  if (relPosix.endsWith('.map')) return false
  if (relPosix.endsWith('.test.js')) return false
  if (relPosix === 'renderer/.vite' || relPosix.startsWith('renderer/.vite/')) return false
  if (relPosix === 'web' || relPosix.startsWith('web/')) return false
  if (relPosix === 'electron-dev' || relPosix.startsWith('electron-dev/')) return false
  if (relPosix === 'relay' || relPosix.startsWith('relay/')) return false
  if (relPosix === 'runtimes' || relPosix.startsWith('runtimes/')) return false
  if (relPosix === 'node-runtime-cache' || relPosix.startsWith('node-runtime-cache/')) return false
  if (relPosix === 'orcad' || relPosix.startsWith('orcad/') || relPosix.startsWith('orcad-') || relPosix.startsWith('.orcad-')) {
    return false
  }
  if (relPosix === 'dev-instance.json') return false
  return true
}

function copyFilteredTree(srcRoot, dstRoot, basePrefix = '') {
  const entries = readdirSync(srcRoot, { withFileTypes: true })
  mkdirSync(dstRoot, { recursive: true })
  for (const entry of entries) {
    const rel = basePrefix ? `${basePrefix}/${entry.name}` : entry.name
    if (!shouldIncludeOutFile(rel)) continue
    const srcPath = join(srcRoot, entry.name)
    const dstPath = join(dstRoot, entry.name)
    if (entry.isDirectory()) {
      copyFilteredTree(srcPath, dstPath, rel)
    } else if (entry.isSymbolicLink() || entry.isFile()) {
      cpSync(srcPath, dstPath, { verbatimSymlinks: true, force: true })
    }
  }
}

function syncSubtree(outRoot, stageOutRoot, relDir) {
  const src = join(outRoot, relDir)
  if (!existsSync(src)) {
    throw new Error(`未找到编译产物目录：${src}`)
  }
  const dst = join(stageOutRoot, relDir)
  rmSync(dst, { recursive: true, force: true })
  copyFilteredTree(src, dst, relDir)
}

function syncFile(outRoot, stageOutRoot, relFile) {
  const src = join(outRoot, relFile)
  if (!existsSync(src)) {
    return
  }
  const dst = join(stageOutRoot, relFile)
  mkdirSync(dirname(dst), { recursive: true })
  cpSync(src, dst, { force: true })
}

function resolveScopeDirs(scope) {
  switch (scope) {
    case 'renderer':
      return ['renderer']
    case 'main':
      return ['main', 'preload', 'shared', 'packages']
    case 'cli':
      return ['cli', 'shared', 'packages']
    case 'all':
      return ['main', 'preload', 'renderer', 'cli', 'shared', 'packages']
    default:
      throw new Error(`Unsupported scope: ${scope}`)
  }
}

function shouldUnpackRelativePath(relPosix, patterns) {
  if (!Array.isArray(patterns) || patterns.length === 0) {
    return false
  }
  return patterns.some((pattern) => minimatch(relPosix, pattern, { dot: true }))
}

function collectAsarStreams(rootDir, unpackPatterns) {
  const streams = []
  const walk = (currentDir, prefix = '') => {
    const entries = readdirSync(currentDir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name)
    )
    for (const entry of entries) {
      const fullPath = join(currentDir, entry.name)
      const relPosix = prefix ? `${prefix}/${entry.name}` : entry.name
      const stat = lstatSync(fullPath)
      if (stat.isDirectory()) {
        const unpacked = shouldUnpackRelativePath(relPosix, unpackPatterns)
        streams.push({ path: relPosix, type: 'directory', unpacked, stat })
        walk(fullPath, relPosix)
      } else if (stat.isSymbolicLink()) {
        const unpacked = shouldUnpackRelativePath(relPosix, unpackPatterns)
        streams.push({
          path: relPosix,
          type: 'link',
          unpacked,
          stat,
          symlink: readlinkSync(fullPath),
          streamGenerator: () => createReadStream(fullPath)
        })
      } else if (stat.isFile()) {
        const unpacked = shouldUnpackRelativePath(relPosix, unpackPatterns)
        streams.push({
          path: relPosix,
          type: 'file',
          unpacked,
          stat,
          streamGenerator: () => createReadStream(fullPath)
        })
      }
    }
  }
  walk(rootDir)
  return streams
}

function readOrcaVersionAndCommit() {
  const pkg = JSON.parse(readFileSync(join(orcaRoot, 'package.json'), 'utf8'))
  let commit = process.env.ORCA_BUILD_COMMIT || 'unknown'
  if (commit === 'unknown') {
    try {
      commit = execFileSync('git', ['-C', repoRoot, 'rev-parse', '--short=12', 'HEAD'], {
        encoding: 'utf8'
      }).trim()
    } catch {
      commit = 'local'
    }
  }
  return { version: pkg.version, commit }
}

async function main() {
  const { resourcesDir, scope, skipVerify } = parseArgs(process.argv.slice(2))
  const existingAsar = join(resourcesDir, 'app.asar')
  const existingUnpacked = join(resourcesDir, 'app.asar.unpacked')
  if (!existsSync(existingAsar)) {
    throw new Error(`目标应用缺少 app.asar：${existingAsar}`)
  }

  const outRoot = join(orcaRoot, 'out')
  const workDir = mkdtempSync(join(tmpdir(), 'codex-workbench-repack-'))
  const extractDir = join(workDir, 'app')
  const nextAsar = join(workDir, 'app.asar')
  const nextUnpacked = join(workDir, 'app.asar.unpacked')

  try {
    // Extract existing app.asar (plus its unpacked sibling) as base so untouched assets
    // like package.json, resources, out/mobile-web, and out/native remain intact.
    asar.extractAll(existingAsar, extractDir)

    const stageOutRoot = join(extractDir, 'out')
    mkdirSync(stageOutRoot, { recursive: true })
    for (const dir of resolveScopeDirs(scope)) {
      syncSubtree(outRoot, stageOutRoot, dir)
    }
    syncFile(outRoot, stageOutRoot, 'package.json')

    const { version, commit } = readOrcaVersionAndCommit()
    const outPkgPath = join(stageOutRoot, 'package.json')
    if (existsSync(outPkgPath)) {
      const outPkg = JSON.parse(readFileSync(outPkgPath, 'utf8'))
      writeFileSync(outPkgPath, `${JSON.stringify({ ...outPkg, version }, null, 2)}\n`, 'utf8')
    }

    const streams = collectAsarStreams(extractDir, builderConfig.asarUnpack)
    await asar.createPackageFromStreams(nextAsar, streams)

    rmSync(existingAsar, { force: true })
    rmSync(existingUnpacked, { recursive: true, force: true })
    cpSync(nextAsar, existingAsar, { force: true })
    if (existsSync(nextUnpacked)) {
      cpSync(nextUnpacked, existingUnpacked, { recursive: true, force: true, verbatimSymlinks: true })
    }

    if (scope === 'all' || scope === 'main') {
      const srcLaunchPlugins = join(orcaRoot, 'resources', 'plugins', 'launch')
      const dstLaunchPlugins = join(resourcesDir, 'plugins', 'launch')
      if (existsSync(srcLaunchPlugins)) {
        rmSync(dstLaunchPlugins, { recursive: true, force: true })
        mkdirSync(dirname(dstLaunchPlugins), { recursive: true })
        cpSync(srcLaunchPlugins, dstLaunchPlugins, { recursive: true, force: true })
      }
    }

    if (process.platform === 'darwin') {
      if (scope === 'all' || scope === 'cli') {
        const srcLauncher = join(orcaRoot, 'resources', 'darwin', 'bin', 'orca')
        const dstLauncher = join(resourcesDir, 'bin', 'orca')
        if (existsSync(srcLauncher)) {
          mkdirSync(dirname(dstLauncher), { recursive: true })
          cpSync(srcLauncher, dstLauncher, { force: true })
          chmodSync(dstLauncher, 0o755)
        }
      }
      const architecture = process.arch === 'arm64' ? 'arm64' : 'x64'
      writeMacBuildCompatibility(resourcesDir, { version, commit, architecture })
    }

    if (!skipVerify) {
      const unpackedOut = join(existingUnpacked, 'out')
      for (const required of ['cli/index.js', 'main/daemon-entry.js', 'renderer/index.html']) {
        const candidate = join(unpackedOut, required)
        if (!existsSync(candidate)) {
          throw new Error(`增量重组后缺少关键文件：${candidate}`)
        }
      }
      verifySkillsCliRuntime(unpackedOut, resourcesDir, { executeCommands: false })
    }

    const asarSizeMb = (statSync(existingAsar).size / 1024 / 1024).toFixed(1)
    console.log(
      JSON.stringify({
        ok: true,
        scope,
        resourcesDir,
        version,
        commit,
        asarSizeMb: Number(asarSizeMb)
      })
    )
  } finally {
    rmSync(workDir, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(error?.stack ?? String(error))
  process.exit(1)
})
