// A bot's home folder: what it is (SOUL.md), what it remembers (MEMORY.md, memory/) and the files that point its agent at both.
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { BOT_MEMORY_SEED_INTRO } from '../../shared/bot-memory-lines'
import type { Bot } from '../../shared/bot-types'
import { starterSoul } from '../../shared/bot-soul'
import { normalizeRuntimePathForComparison } from '../../shared/file-access/cross-platform-path'
import { errnoCodeOrUnknown } from '../../shared/errors/errno-code'
import type { ProjectGroup } from '../../shared/project/groups/project-group-types'
import { getDiskBaselineSignature } from '../../shared/file-write/disk-baseline-signature'
import { writeLocalTextFileWithDiskPrecondition } from '../filesystem/local-file-io/local-disk-write-precondition'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'
import { getCanonicalUserDataPath } from '../persistence/loading-store/user-data-path'
import { localizedBotHomeText } from './bot-home-localization'

/** The disk a bot home lives on; only this computer's today, an SSH/WSL adapter later. */
export type BotHomeFilesystem = {
  /** Null when the file is missing or unreadable. */
  readText(path: string): Promise<string | null>
  /** Null when the file is missing or unreadable. */
  readBytes(path: string): Promise<Buffer | null>
  /** A folder's entry names; none when it is missing or unreadable. */
  listNames(path: string): Promise<string[]>
  /** A file's size and last change; null when it is missing or unreadable. */
  statFile(path: string): Promise<{ size: number; mtimeMs: number } | null>
  writeBytes(path: string, bytes: Uint8Array): Promise<void>
  /** Replaces the file whole or not at all: a crash mid-write leaves the old one. */
  replaceBytes(path: string, bytes: Uint8Array): Promise<void>
  /** `exclusive` leaves an existing file untouched and reports false. */
  writeText(path: string, text: string, options?: { exclusive?: boolean }): Promise<boolean>
  /** Writes `text` only if the file still holds `expected`; false when it changed meanwhile. */
  replaceText(path: string, expected: string, text: string): Promise<boolean>
  /** Creates missing parents; false when `path` itself already existed, so two creators never share it. */
  reserveDirectory(path: string): Promise<boolean>
  makeDirectory(path: string): Promise<void>
  removeTree(path: string): Promise<void>
}

export const localBotHomeFilesystem: BotHomeFilesystem = {
  readText: (path) => readFile(path, 'utf8').catch(() => null),
  readBytes: (path) => readFile(path).catch(() => null),
  listNames: (path) => readdir(path).catch(() => []),
  statFile: (path) =>
    stat(path).then(
      ({ size, mtimeMs }) => ({ size, mtimeMs }),
      () => null
    ),
  writeBytes: (path, bytes) => writeFile(path, bytes),
  replaceBytes: (path, bytes) => writeFileDurable(durableWriteTempPath(path), path, bytes),
  writeText: async (path, text, options) => {
    try {
      await writeFile(path, text, options?.exclusive ? { flag: 'wx' } : undefined)
      return true
    } catch (error) {
      if (options?.exclusive && errnoCodeOrUnknown(error) === 'EEXIST') {
        return false
      }
      throw error
    }
  },
  replaceText: async (path, expected, text) =>
    (
      await writeLocalTextFileWithDiskPrecondition(path, text, {
        expectedSignature: getDiskBaselineSignature(expected)
      })
    ).ok,
  reserveDirectory: async (path) => {
    await mkdir(dirname(path), { recursive: true })
    try {
      await mkdir(path)
      return true
    } catch (error) {
      if (errnoCodeOrUnknown(error) === 'EEXIST') {
        return false
      }
      throw error
    }
  },
  makeDirectory: async (path) => {
    await mkdir(path, { recursive: true })
  },
  removeTree: (path) => rm(path, { recursive: true, force: true })
}

export type BotsRootPaths = {
  userData: string
  appData: string
  home: string
  xdgDataHome?: string
}

// A shared-home SSH server's per-machine data root, `~/.orca-<machine key prefix>`.
const MACHINE_DATA_ROOT = /^\.orca-[a-f0-9]{8}$/u

/** The hidden Bots project group's folder: `~/.orca/bots` for every profile a real setup runs on
 *  (desktop, shared dev, orcad's defaults, shared-home servers), `<userData>/bots` for any other
 *  data folder, so isolated runs never write into the real setup. */
export function botsRootFolder(paths: BotsRootPaths = currentBotsRootPaths()): string {
  // Case-folded: app.setName can recase a default profile's path on case-insensitive disks.
  const comparable = (path: string) => normalizeRuntimePathForComparison(path).toLowerCase()
  const userData = comparable(paths.userData)
  const standardProfiles = [
    join(paths.appData, 'orca'),
    join(paths.appData, 'orca-dev'),
    join(paths.home, '.orca'),
    ...(paths.xdgDataHome ? [join(paths.xdgDataHome, 'Orca')] : []),
    ...(paths.xdgDataHome ? [join(paths.xdgDataHome, 'Orca')] : [])
  ].map(comparable)
  const machineDataRoot =
    comparable(dirname(paths.userData)) === comparable(paths.home) &&
    MACHINE_DATA_ROOT.test(basename(userData))
  return standardProfiles.includes(userData) || machineDataRoot
    ? join(paths.home, '.orca', 'bots')
    : join(paths.userData, 'bots')
}

function currentBotsRootPaths(): BotsRootPaths {
  return {
    userData: getCanonicalUserDataPath(),
    appData: getAppEnvironment().getPath('appData'),
    home: homedir(),
    xdgDataHome: process.env.XDG_DATA_HOME || undefined
  }
}

/** Bots are listed as bots, never as a project. */
export function isBotsProjectGroup(
  group: Pick<ProjectGroup, 'parentPath' | 'connectionId'>,
  botsRoot: string = botsRootFolder()
): boolean {
  return (
    !group.connectionId &&
    typeof group.parentPath === 'string' &&
    normalizeRuntimePathForComparison(group.parentPath) ===
      normalizeRuntimePathForComparison(botsRoot)
  )
}

/** `<bots root>/<bot.folder>`. */
export function botHomeFolder(
  bot: Pick<Bot, 'folder'>,
  botsRoot: string = botsRootFolder()
): string {
  return join(botsRoot, bot.folder)
}

type BotHomeFile = { path: string; text: string }

/** Orca owns these and rewrites them whenever they differ. */
export function generatedBotHomeFiles(bot: Bot): BotHomeFile[] {
  const clearedLook = bot.avatarRevision ? null : undefined
  return [
    {
      path: 'AGENTS.md',
      text: [
        `# ${bot.name}`,
        '',
        `你是 ${bot.name}，运行于 Orca的 Bot。此目录是你的主目录。`,
        '',
        '- SOUL.md 说明你的身份与工作方式，只有用户要求时才修改。',
        '- 日常回复、记忆和工作说明使用简体中文；文件名、命令、配置字段及必要技术名词保留原样。',
        '- MEMORY.md 是你的记忆：每行一条事实，详情在 memory/<topic>.md。',
        '- 持续更新记忆：新条目注明日期，绝不保存秘密。移除或替换条目须使用 `orca bot memory forget --fact "<原文>"`；用其他方式移除的条目会被恢复。',
        '',
        '本文件、CLAUDE.md 与 bot.json 由工作台维护，手动修改会被覆盖。',
        ''
      ].join('\n')
    },
    { path: 'CLAUDE.md', text: '@AGENTS.md\n' },
    {
      path: 'bot.json',
      text: `${JSON.stringify(
        {
          id: bot.id,
          name: bot.name,
          agent: bot.agent,
          avatar: bot.avatar,
          avatarColor: bot.avatarColor ?? clearedLook,
          avatarOutfit: bot.avatarOutfit ?? clearedLook,
          generatedOverMascot: bot.generatedOverMascot,
          avatarRevisionEpoch: bot.avatarRevisionEpoch,
          // Kept here as well as in the record, which saves on a debounce: after a crash the higher of
          // the two is still at least every revision a write acknowledged.
          ...(bot.avatarRevision ? { avatarRevision: bot.avatarRevision } : {}),
          members: bot.members,
          ...(bot.skillProjects?.length ? { skillProjects: bot.skillProjects } : {})
        },
        null,
        2
      )}\n`
    }
  ]
}

/** The user's own; written only when missing, so a re-created bot keeps its soul and memory. A bot
 *  made from a template or proposal starts with that soul instead of the starter. */
export function seededBotHomeFiles(bot: Bot, soul?: string): BotHomeFile[] {
  return [
    {
      path: 'SOUL.md',
      text: soul ?? starterSoul(bot.name)
    },
    { path: 'MEMORY.md', text: BOT_MEMORY_SEED }
  ]
}

export const BOT_MEMORY_SEED = `# 记忆\n\n${BOT_MEMORY_SEED_INTRO}\n`

/** Safe to repeat: seeded files are never overwritten and generated ones are written only on change. */
export async function writeBotHome(
  fs: BotHomeFilesystem,
  folder: string,
  bot: Bot,
  soul?: string
): Promise<void> {
  await assertBotOwnsHome(fs, folder, bot.id)
  await fs.makeDirectory(join(folder, 'memory'))
  for (const file of seededBotHomeFiles(bot, soul)) {
    const path = join(folder, file.path)
    await fs.writeText(path, file.text, { exclusive: true })
    const before = await fs.readText(path)
    if (before !== null) {
      const after = localizedBotHomeText(file.path, before)
      if (after !== before) {
        await fs.replaceText(path, before, after)
      }
    }
  }
  for (const file of generatedBotHomeFiles(bot)) {
    const path = join(folder, file.path)
    if ((await fs.readText(path)) !== file.text) {
      await fs.writeText(path, file.text)
    }
  }
}

/** Refuses a home whose bot.json names another bot; a missing one (new or partly removed home) is this bot's. */
export async function assertBotOwnsHome(
  fs: BotHomeFilesystem,
  folder: string,
  botId: string
): Promise<void> {
  const text = await fs.readText(join(folder, 'bot.json'))
  let id: unknown
  try {
    const record: unknown = text === null ? null : JSON.parse(text)
    id = typeof record === 'object' && record !== null && 'id' in record ? record.id : undefined
  } catch {
    id = undefined
  }
  if (typeof id === 'string' && id !== botId) {
    throw new Error('bot_folder_not_owned')
  }
}
