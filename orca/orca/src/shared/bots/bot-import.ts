// Bringing a bot over from another app: the new bot reads the old one's files itself in its first turn
// (no per-app parser), guided by the orca-cli `bot-import` reference.
import * as z from 'zod'
import { BOT_CREATED_KICKOFF } from '../bot-created-kickoff'
import { type BotSharedFrom, botShareKickoff } from './bot-shared-from'
import { botTemplate, botTemplateKickoff } from './bot-templates'
import { getRuntimePathBasename } from '../file-access/cross-platform-path'

export const BOT_IMPORT_APPS = ['openclaw', 'hermes', 'openbot', 'export'] as const
export type BotImportApp = (typeof BOT_IMPORT_APPS)[number]

export const BOT_IMPORT_APP_LABELS: Record<BotImportApp, string> = {
  openclaw: 'OpenClaw',
  hermes: 'Hermes',
  openbot: 'OpenBot',
  export: '其他应用'
}

const path = z.string().trim().min(1).max(1024)

/** Where the old bot is: an app's folder on this computer, or what the old bot exported for the owner. */
export const BotImportFromSchema = z.object({
  app: z.enum(BOT_IMPORT_APPS),
  /** The old bot's own folder (an OpenClaw workspace, a Hermes profile), or the export folder. */
  path,
  /** The old bot's id in its app (an OpenClaw agent id, a Hermes profile name); absent for an export. */
  agent: z.string().trim().min(1).max(200).optional(),
  /** Files the owner dropped in besides the folder. */
  files: z.array(path).max(50).optional()
})
export type BotImportFrom = z.infer<typeof BotImportFromSchema>

/** What a bot keeps of where it came from: enough to send its first turn again, and to find it on a re-import. */
export const BotImportedFromSchema = BotImportFromSchema.extend({
  /** The old bot's name. */
  name: z.string().trim().min(1).max(200).optional(),
  /** Whether the old bot's reply was saved in the new bot's home. */
  reply: z.boolean().optional()
})
export type BotImportedFrom = z.infer<typeof BotImportedFromSchema>

/** What the old bot wrote back when asked for its setup; saved in the new bot's home, never sent as a turn. */
export const BOT_IMPORT_REPLY_MAX = 200_000
export const BOT_IMPORT_REPLY_FILE = 'import/old-bot-reply.md'

/** The message the owner pastes into an old bot whose files Orca can't see. */
export const BOT_IMPORT_EXPORT_PROMPT =
  '我准备迁移到另一个助手，需要完整复制你的配置。不要修改、暂停或删除任何内容。如果配置保存在文件中（人格或灵魂、记忆、用户笔记、技能、例行任务），请将原样副本存入我的 Downloads 下名为 <你的名称>-export 的目录，然后列出所保存的文件。不在文件中的配置请在回复中完整写出。绝不包含密码、API 密钥、令牌或 Cookie。'

/** "research-desk" → "Research desk". */
export function botNameFromId(id: string): string {
  const words = id.replace(/[_-]+/g, ' ').trim()
  return words ? (words[0]?.toUpperCase() ?? '') + words.slice(1) : id
}

/** A name for the new bot from the folder the old bot made: "sage-export" (what the prompt asks for) is "Sage". */
export function botNameFromExportFolder(path: string): string | null {
  const id = getRuntimePathBasename(path).replace(/[-_ ]export$/i, '')
  return id.replace(/[-_ ]+/g, '') ? botNameFromId(id) : null
}

/** Orca's first turn to a bot made from another app's bot: setup becomes the import. */
export function botImportKickoff(from: BotImportedFrom, botName: string): string {
  const app = BOT_IMPORT_APP_LABELS[from.app]
  const where =
    from.app === 'export'
      ? [
          `其文件位于 ${from.path}`,
          ...(from.files?.length ? [`，另附 ${from.files.join('、')}`] : []),
          from.reply ? `。它的完整回复位于你主目录的 ${BOT_IMPORT_REPLY_FILE}。` : '。'
        ].join('')
      : `原助手${from.agent ? `“${from.agent}”` : ''}的文件位于 ${from.path}。`
  return [
    `${BOT_CREATED_KICKOFF} 用户创建你，是为了从 ${app} 接管“${from.name ?? botName}”。${where}`,
    '按迁入流程处理，替代常规初始化：先运行 `orca skills get orca-cli --reference bot-import`。'
  ].join('\n\n')
}

/** Orca's first turn to a new bot, sent again by Try again: an import's for a bot made from another
 *  app's, a link's for one made from a shared link, a template's for one made from a template. */
export function botFirstKickoff(bot: {
  name: string
  importedFrom?: BotImportedFrom
  sharedFrom?: Pick<BotSharedFrom, 'sharedBy'>
  templateId?: string
}): string {
  if (bot.importedFrom) {
    return botImportKickoff(bot.importedFrom, bot.name)
  }
  if (bot.sharedFrom) {
    return botShareKickoff(bot.sharedFrom)
  }
  const template = botTemplate(bot.templateId)
  return template ? botTemplateKickoff(template) : BOT_CREATED_KICKOFF
}

/** A bot found in another app on this computer. */
export type BotImportCandidate = {
  /** The old bot's id in its app. */
  agent: string
  name: string
  /** Its folder, with the home folder as `~`. */
  path: string
  /** The folder as the host reads it. */
  absolutePath: string
  /** The Orca bot an earlier import made from it, while that bot still exists. */
  importedAs?: { botId: string; name: string }
}

/** An app found on this computer, with the bots in it. */
export type BotImportSource = {
  app: Exclude<BotImportApp, 'export'>
  /** The app's folder, with the home folder as `~`. */
  home: string
  bots: BotImportCandidate[]
}

/** The first-bot nudge's line: OpenClaw's bots, else Hermes'; the apps with the most users first. */
export function botImportNudge(
  sources: readonly BotImportSource[]
): { app: 'openclaw' | 'hermes'; label: string; count: number } | null {
  for (const app of ['openclaw', 'hermes'] as const) {
    const count = sources.find((source) => source.app === app)?.bots.length ?? 0
    if (count > 0) {
      return { app, label: BOT_IMPORT_APP_LABELS[app], count }
    }
  }
  return null
}
