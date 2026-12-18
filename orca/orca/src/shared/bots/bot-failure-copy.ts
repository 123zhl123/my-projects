// One English table for bot failures people see: main keeps the English for the CLI and older
// clients and sends the code with it, and each client translates by code.
import type { BotChatTranslate } from './bot-chat-tree'

export const BOT_FAILURE_COPY = {
  lookUnfinished: '上次巡视没有完成。',
  lookTimedOut: '上次巡视在 {{minutes}} 分钟后被停止。',
  lookInterrupted: '上次巡视期间 Orca 停止了。',
  lookCouldNotStart: '上次巡视无法开始。',
  lookAsleep: '这台电脑处于睡眠状态，错过了上次巡视。',
  tidyUpUnfinished: '上次整理没有完成。',
  tidyUpTimedOut: '上次整理在 {{minutes}} 分钟后被停止。',
  tidyUpCouldNotStart: '上次整理无法开始。',
  tidyUpAsleep: '这台电脑处于睡眠状态，错过了上次整理。',
  tidyUpUnreadChats: '上次整理无法读取它的聊天，因此没有运行。',
  tidyUpNoDraft: '上次整理没有回复新的 MEMORY.md。',
  tidyUpNoOps: '上次整理的回复不是 Orca 能读取的更改列表。',
  tidyUpAllSkipped:
    'Orca 跳过了上次整理要求的所有更改，因此没有任何变化。（{{detail}}）',
  tidyUpNotListLines: '上次整理没有运行：MEMORY.md 中有不少不是列表行的内容，而整理只读取列表行。',
  tidyUpMovedOnly:
    '上次整理把状态行移到了 memory/journal/，但 Orca 无法使用它回复的其余部分。（{{detail}}）',
  tidyUpBadTopic: '上次整理指定了 Orca 无法写入的主题文件，因此没有任何变化。',
  tidyUpTooLong: '上次整理的 MEMORY.md 超过 {{max}} 行且没有变短，因此没有任何变化。',
  tidyUpTooManyRemoved: '上次整理一次删去了太多行，因此没有任何变化。',
  tidyUpTooManyAdded: '上次整理一次添加了太多新行，因此没有任何变化。',
  tidyUpNotCopied:
    '上次整理归档了一行 MEMORY.md 中没有的内容；新信息应写进 MEMORY.md，因此没有任何变化。',
  tidyUpTooManyFiled: '上次整理一次归档了超过 {{max}} 行，因此没有任何变化。',
  tidyUpChanged: '上次整理期间 MEMORY.md 发生了变化，因此没有任何变化。',
  tidyUpNotApplied: '上次整理的更改无法保存，因此没有任何变化。',
  toolGone: '这个机器人已经没有那个工具了。',
  toolDetailsInvalid: '工具信息无效。请检查名称、URL 或可执行文件以及各项值。',
  toolDestinationChanged: '凭据的目标地址已更改。请重新输入已保存的值，或删除对应的行。',
  toolSavedValueGone: '那个已保存的值不再可用。请重新输入，或删除它所在的行。',
  toolValueMissing: '请为每一行输入值，或删除该行。',
  toolCredentialsUnreadable: '无法读取机器人已保存的工具凭据。请重新输入该工具的值。',
  toolSignInManaged: '这个工具由 Orca 登录。请改为登录或退出它。',
  toolCredentialsRaced: '机器人的工具凭据已在另一个 Orca 中更改。请重试。',
  toolSourceManaged: '这个工具由 Orca 管理。请到你设置它的地方更改。',
  toolValuesUnmoved: '有个工具仍保存着它的值。请重新打开机器人的工具以迁移这些值。',
  googleAccountsChanged: '这个 bot 的 Google 账户在你打开后有变化，请重新检查并保存。',
  toolCodexCheckFailed: 'Codex 无法检查或连接这些工具。请检查它的设置后重试。',
  toolCodexNoThread: 'Codex 没有启动用于检查工具的线程。',
  toolSignInFolderFailed: '无法准备登录文件夹：{{detail}}',
  toolClaudePrepareFailed: '无法在 Claude Code 中准备 {{name}}。请检查工具配置。',
  toolNameTaken: '这个机器人已经有名为 {{name}} 的工具。',
  toolNameTakenByAgent:
    '你的 {{agent}} 已经有名为 {{name}} 的工具，这个机器人也会获得它。请用 --name 换一个名称。',
  toolNameTakenByCodexStdio:
    '你的 Codex 已经有名为 {{name}} 的本地工具，所以这个机器人的 {{name}} 无法运行。请重命名这个机器人的工具。',
  toolNotUpdated: '工具没有更新。',
  toolSignInAddressIncomplete: '请粘贴登录页面最后停留的完整地址。',
  toolSignInAddressWrong:
    '这不是本次登录结束时的地址。请用“连接”重新开始，登录后粘贴浏览器显示的地址。',
  toolSignInEnded: '登录已经结束或超时。请用“连接”重新开始。',
  toolNotFound: '这个机器人没有名为 {{name}} 的工具。',
  toolNeedsNoSignIn: '{{name}} 使用已保存的值，无需登录。',
  toolSignInAgentUnsupported:
    'Orca 只为 Claude Code 和 Codex 登录 {{name}}。请改为用它的登录值添加。',
  toolCodexNoSignInPage: 'Codex 没有提供 {{name}} 的登录页面。',
  toolClaudeSignInFailed: 'Claude 无法开始登录 {{name}}。',
  toolClaudeNoSignInPage: 'Claude 没有打开 {{name}} 的登录页面。',
  groupMessageIdReused: '消息标识已被使用。',
  groupChangedBeforeSend: '群组已更改。发送前请查看当前成员。',
  groupEmptyBeforeSend: '所有机器人都已离开这个群组。发送前请添加一个机器人。',
  groupRequestUnverifiable: '无法验证排队中的原始群组请求。',
  groupTurnInactive: '这个群组请求或成员已不再有效。',
  groupBotUnavailable: '这个机器人已暂停或不可用。没有改用其他机器人。',
  groupBotTwice: '每个机器人只能选一次。',
  groupBotGone: '所选的一个机器人已不再可用。',
  groupLocalOnly: '群组目前只支持这台本地主机上的机器人。',
  groupChanged: '群组已更改。请重新打开此对话框后重试。',
  groupReplierGone: '请在“房间回复”中选择一位当前成员。',
  groupEmptyBeforeThread: '所有机器人都已离开这个群组。开始话题前请添加一个机器人。',
  groupNeedsLocalBot: '这个群组至少需要一个在这台电脑上的机器人。',
  groupNameTaken: '{{name}} 已在这个群组中。成员需要不同的名称，提及才不会混淆。',
  // Sent only by hosts from before phones and paired windows could post to such groups.
  groupPostFromHost: '要在包含其他电脑上机器人的群组中发帖，请使用 {{host}}。',
  groupPeerTooOld: '请更新 {{host}} 上的 Orca，才能把它的机器人加入群组。',
  groupMentionAmbiguous: '请先修正有歧义的机器人提及，再发送。',
  groupMentionUnavailable: '请先修正不可用或有歧义的机器人提及，再发送。',
  groupReplierNotMember: '请在“房间回复”中选择一位当前的房间成员。',
  groupMailNeverStarted: '这封邮件从未开始一轮对话。',
  groupRemoteUnreachable: '无法连接 {{host}}。{{detail}}',
  groupRemoteUnreachableRetry: '无法连接 {{host}}。{{detail}} 重新发布即可重试。',
  attachmentUnreadable: '无法读取 {{name}}。',
  attachmentTooLarge: '{{name}} 超过 {{maxMb}} MB。',
  attachmentUploading: '{{name}} 仍在上传。',
  attachmentExpired: '{{names}}：此附件已过期。请重新附加。',
  commentImagesTooMany: '评论最多可附 {{max}} 张图片。',
  commentImagesTooLarge: '这些图片共 {{totalMb}} MB。一条评论最多 {{maxMb}} MB。',
  commentImageNotStored: '评论中只能放粘贴或附加的图片。',
  commentAttachmentsUnavailable: '这台电脑现在无法接收附件。请稍后再评论。',
  commentFileNotAbsolute: '{{path}}：请用完整路径指定文件。',
  commentFilesTooMany: '除图片外，评论最多可附 {{max}} 个文件。',
  commentChatDeleted: '此条目的聊天已删除，因此无法在这里附加文件。',
  commentAttachFailed: '无法附加文件。请稍后再评论。',
  groupImagesTooMany: '群组消息最多可附 {{max}} 张图片。',
  groupImagesTooLarge: '这些图片共 {{totalMb}} MB。一条群组消息最多 {{maxMb}} MB。',
  groupImageNotStored: '群组消息中只能放粘贴或附加的图片。',
  groupAttachmentsUnavailable: '这台电脑现在无法接收附件。请稍后再发送。',
  groupAttachFailed: '无法附加文件。请稍后再发送。'
} as const

export type BotFailureCode = keyof typeof BOT_FAILURE_COPY

export type BotFailureParams = Record<string, string | number>

/** A failure by code, as main sends it next to its English. */
export type BotFailure = { code: BotFailureCode; params?: BotFailureParams }

const SLOT = /\{\{(\w+)\}\}/g

export function isBotFailureCode(value: unknown): value is BotFailureCode {
  return typeof value === 'string' && Object.hasOwn(BOT_FAILURE_COPY, value)
}

export const BOT_FAILURE_CODES: BotFailureCode[] =
  Object.keys(BOT_FAILURE_COPY).filter(isBotFailureCode)

/** The English main shows and the CLI prints; one pass, so a value holding "{{x}}" stays verbatim. */
export function botFailureEnglish(failure: BotFailure): string {
  const params = failure.params ?? {}
  return BOT_FAILURE_COPY[failure.code].replace(SLOT, (slot, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : slot
  )
}

export function botFailure(code: BotFailureCode, params?: BotFailureParams): BotFailure {
  return params && Object.keys(params).length > 0 ? { code, params } : { code }
}

/** The English of each failure in `table`, for main code that passes failures as text. */
export function botFailureEnglishTable<K extends string>(
  table: Record<K, BotFailure>
): Record<K, string> {
  const english: Partial<Record<K, string>> = {}
  for (const name in table) {
    english[name] = botFailureEnglish(table[name])
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the loop filled every key of `table`.
  return english as Record<K, string>
}

/** Thrown in main; RPC sends its English as the message and its code in `data.botFailure`. */
export class BotFailureError extends Error {
  readonly data: { botFailure: BotFailure }

  constructor(code: BotFailureCode, params?: BotFailureParams) {
    const failure = botFailure(code, params)
    super(botFailureEnglish(failure))
    this.name = 'BotFailureError'
    this.data = { botFailure: failure }
  }
}

/** A failure from the wire, or null when its code is unknown here or a slot's value is missing. */
export function readBotFailure(value: unknown): BotFailure | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const code: unknown = 'code' in value ? value.code : undefined
  const params: unknown = 'params' in value ? value.params : undefined
  if (!isBotFailureCode(code)) {
    return null
  }
  const values: BotFailureParams = {}
  if (typeof params === 'object' && params !== null) {
    for (const [name, entry] of Object.entries(params)) {
      if (typeof entry === 'string' || (typeof entry === 'number' && Number.isFinite(entry))) {
        values[name] = entry
      }
    }
  }
  const template = BOT_FAILURE_COPY[code]
  const filled = [...template.matchAll(SLOT)].every(([, name]) => Object.hasOwn(values, name))
  return filled ? botFailure(code, values) : null
}

/** A failure in the reader's language; English is the catalog's fallback. */
export function botFailureText(failure: BotFailure, t: BotChatTranslate): string {
  return t(`bots.failures.${failure.code}`, BOT_FAILURE_COPY[failure.code], failure.params)
}

/** A status line main sent as English with an optional code: translated when the code is known. */
export function botCodedText(english: string, failure: unknown, t: BotChatTranslate): string {
  const known = readBotFailure(failure)
  return known ? botFailureText(known, t) : english
}
