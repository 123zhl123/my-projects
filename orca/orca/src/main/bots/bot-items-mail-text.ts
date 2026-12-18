// What item mail tells the bot (Orca's voice, workflow only). The owner's and other chats' words are
// fenced, so a comment can't pose as Orca's instructions; each mail names its event for `show --after`.
import { fenceQuotedText, inlineUntrusted } from '../../shared/quoted-text-fence'
import { agentSessionAttachmentUploadIdOfPath } from '../../shared/agent-session/agent-session-attachments'
import { BOT_QUIET_MARKER } from '../../shared/bot-quiet-result'
import {
  botItemCommentImages,
  botItemCommentSkills,
  botItemEventId,
  type BotItemCommentImage,
  type BotItemCommentSkill,
  type BotItemStatus
} from '../../shared/bots/bot-items'
import {
  offsetSentImagePromptMarkers,
  remapSentImagePromptMarkers
} from '../../shared/native-chat/transcript/images/native-chat-sent-image-prompt-markers'
import { statusOf } from './bot-items-rows'
import type { BotItemEventRecord, BotItemRecord } from './bot-items-schema'

const STATUS_WORDS: Record<BotItemStatus, string> = {
  planned: 'Planned',
  working: '进行中',
  waiting: 'Waiting',
  needs_you: '待用户处理',
  done: 'Done',
  canceled: 'Canceled'
}

function itemName(item: Pick<BotItemRecord, 'number' | 'title'>): string {
  return `item ${item.number} "${inlineUntrusted(item.title)}"`
}

function isClosed(status: BotItemStatus): boolean {
  return status === 'done' || status === 'canceled'
}

function statusWords(from: BotItemStatus, to: BotItemStatus): string {
  if (to === 'done') {
    return '已标记完成'
  }
  if (to === 'canceled') {
    return '已取消'
  }
  return isClosed(from) ? `重新打开并设为 ${STATUS_WORDS[to]}` : `已移至 ${STATUS_WORDS[to]}`
}

type Change = { event: BotItemEventRecord; item: BotItemRecord }

/** The one mail a write sends the chat whose items it changed, when that chat didn't make it; null when
 *  nothing in it is worth a mail. */
export function botItemChangeMail(
  changes: readonly Change[]
): { subject: string; body: string } | null {
  const actor = changes[0]?.event.actor
  const who =
    actor?.kind === 'owner'
      ? '用户'
      : actor?.kind === 'bot'
        ? actor.botId === changes[0]?.item.ownerBotId
          ? '你的其他会话'
          : '另一个智能体'
        : null
  const lines = changes.flatMap((change) => {
    const what = changeWords(change.event)
    return what ? [{ ...change, what }] : []
  })
  const first = lines[0]
  if (!who || !first) {
    return null
  }
  const items = new Map(lines.map(({ item }) => [item.uid, item]))
  const named = items.size === 1 ? itemName(first.item) : `${items.size} items`
  // The mail carries every comment's images in order, so each comment's [Image #N] counts past the last's.
  let imagesBefore = 0
  const body = lines.map(({ event, item, what }) => {
    const said = event.kind === 'commented' ? commentWords(event, imagesBefore) : ''
    imagesBefore += event.kind === 'commented' ? botItemCommentImages(event.data).length : 0
    return `- ${itemName(item)}: ${what} (event ${botItemEventId(event.id)})${said}`
  })
  const commentedOn = (answers: boolean) =>
    new Set(
      lines.flatMap(({ event, item }) =>
        event.kind === 'commented' && isAnswer(event) === answers ? [item.uid] : []
      )
    )
  const repliedOn = commentedOn(false)
  const answeredOn = commentedOn(true)
  // The owner's answer or other comment on a Needs you item moves it to In progress with it.
  const movedWith = (on: Set<string>, event: BotItemEventRecord, item: BotItemRecord) =>
    actor?.kind === 'owner' &&
    on.has(item.uid) &&
    event.kind === 'status' &&
    statusOf(event.data.from) === 'needs_you' &&
    statusOf(event.data.to) === 'working'
  const movedByReply = (event: BotItemEventRecord, item: BotItemRecord) =>
    movedWith(repliedOn, event, item) || movedWith(answeredOn, event, item)
  const replied = lines.some(({ event, item }) => movedWith(repliedOn, event, item))
  const tos = lines.flatMap(({ event, item }) =>
    event.kind === 'status' && !movedByReply(event, item) ? [statusOf(event.data.to)] : []
  )
  const answered = lines.some(({ event }) => isAnswer(event))
  const next = [
    answered
      ? '用户已回答问题，事项恢复为进行中，请按回答继续。新问题组会替换仍未回答的旧问题；只有仍然有效的旧问题才需重新加入。'
      : null,
    replied
      ? '用户回复了问题，事项已恢复为进行中。新问题组会替换未回答的旧问题，仍有效的问题才重新加入。'
      : null,
    tos.some(isClosed) ? '已关闭事项若仍关联运行中的工作，应停止或重新安排该工作。' : null,
    tos.includes('waiting') ? '等待中的事项以说明中的条件为准；条件未发生前不要重新启动。' : null,
    tos.some((to) => !isClosed(to) && to !== 'waiting') ? '从事项移交后的位置接续处理。' : null
  ].filter((line) => line !== null)
  const subjectWhat = lines.length === 1 ? first.what : items.size === 1 ? 'updated' : 'changed'
  return {
    subject: `${who} ${subjectWhat} (${named})`,
    body: [
      `${who} changed ${named}:`,
      ...body,
      '',
      ...(next.length > 0 ? [next.join(' '), ''] : []),
      `操作前使用 \`orca bot item show <n>\` 核对；事项可能已变化，崩溃后消息也可能重复。没有需要处理的变化时，用 ${BOT_QUIET_MARKER} 保持静默。`
    ].join('\n')
  }
}

/** The comment fenced, then its images by number and host path: the chat shows them with this mail,
 *  and the paths stay for a mail that arrives as a pointer or to an agent without image input. */
function commentWords(event: BotItemEventRecord, imagesBefore: number): string {
  const images = botItemCommentImages(event.data)
  const text = offsetSentImagePromptMarkers(str(event.data.text) ?? '', images.length, imagesBefore)
  const said = text.trim() ? `:\n${fenceQuotedText(text)}` : ''
  return `${said}${skippedNote(event.data.skipped)}${imagesNote(images, imagesBefore)}${skillsNote(botItemCommentSkills(event.data))}`
}

/** The questions of the answered set the owner skipped: they are closed, unanswered. */
function skippedNote(skipped: unknown): string {
  const questions = Array.isArray(skipped)
    ? skipped.filter((question): question is string => typeof question === 'string')
    : []
  if (questions.length === 0) {
    return ''
  }
  const named = questions.map((question) => `"${quoted(inlineUntrusted(question))}"`).join(', ')
  const closed =
    questions.length === 1
      ? `以下问题未获回答便已关闭：${named}。如果仍然重要`
      : `以下问题未获回答便已关闭：${named}。如果其中某项仍然重要`
  return `
  [工作台：用户跳过了本组其余问题，所以 ${closed}，需要时放在新问题组中重新提问。]`
}

const quoted = (text: string): string => text.replaceAll('"', '\\"')

/** Skills picked in the comment, as chat sends a picked skill: by the file its agent loads. */
function skillsNote(skills: readonly BotItemCommentSkill[]): string {
  if (skills.length === 0) {
    return ''
  }
  const named = skills
    // By name alone: the comment's token is `/name` or `$name` by the bot's agent.
    .map(({ name, path }) => `${inlineUntrusted(name)} "${quoted(inlineUntrusted(path, 4096))}"`)
    .join(', ')
  const which = skills.length === 1 ? 'a skill' : `${skills.length} skills`
  return `
  [工作台：用户为本次请求选择了 ${which}，请分别读取并遵循技能文件：${named}]`
}

/** `sent`: the images go with the mail as image-refs; otherwise only their paths do. */
function imagesNote(images: readonly BotItemCommentImage[], imagesBefore = 0, sent = true): string {
  if (images.length === 0) {
    return ''
  }
  const paths = images
    .map(
      ({ path }, index) => `[Image #${imagesBefore + index + 1}] "${inlineUntrusted(path, 4096)}"`
    )
    .join(', ')
  const count = images.length === 1 ? '一张图片' : `${images.length} images`
  const them = images.length === 1 ? 'it' : 'them'
  const see = sent ? `，作为本消息的附件发送。看不到 ${them} 时请打开` : `; open ${them}`
  return `
  [工作台：用户附上了 ${count}${see}，请用图片工具查看：${paths}]`
}

/** Every image the owner's comments in this mail attached, oldest first. */
export function botItemMailImages(changes: readonly { event: BotItemEventRecord }[]): string[] {
  return changes.flatMap(({ event }) =>
    event.kind === 'commented' ? botItemCommentImages(event.data).map(({ path }) => path) : []
  )
}

export function botItemMailWithoutExpiredImages(
  changes: readonly Change[],
  expired: ReadonlySet<string>
): Change[] {
  return changes.map(({ event, item }) => {
    if (event.kind !== 'commented') {
      return { event, item }
    }
    const kept: BotItemCommentImage[] = []
    const positions = botItemCommentImages(event.data).map((image) => {
      const uploadId = agentSessionAttachmentUploadIdOfPath(image.path)
      if (uploadId && expired.has(uploadId)) {
        return null
      }
      kept.push(image)
      return kept.length
    })
    if (kept.length === positions.length) {
      return { event, item }
    }
    const text = remapSentImagePromptMarkers(str(event.data.text) ?? '', positions)
    return { event: { ...event, data: { ...event.data, text, images: kept } }, item }
  })
}

function changeWords(event: BotItemEventRecord): string | null {
  switch (event.kind) {
    case 'commented':
      return isAnswer(event) ? `已回答你的问题 ${str(event.data.answers)}` : 'commented'
    case 'status': {
      const note = str(event.data.note)
      const words = statusWords(statusOf(event.data.from), statusOf(event.data.to))
      return `${words}${note ? `: "${inlineUntrusted(note, 400)}"` : ''}`
    }
    case 'edited':
      return '已编辑'
    case 'linked':
      return '已添加关联'
    default:
      return null
  }
}

/** The request mail an item made for another bot, or another chat, carries; the item is made once
 *  it lands, under this uid. */
export function botItemRequestMail(item: {
  uid: string
  title: string
  doneMeans: string | null
}): { subject: string; body: string } {
  const doneMeans = item.doneMeans
    ? `
验收条件：${inlineUntrusted(item.doneMeans, 400)}`
    : ''
  return {
    subject: `新事项：${inlineUntrusted(item.title)}`,
    body: `为你新增了事项“${inlineUntrusted(item.title)}”。${doneMeans}
先用 \`orca bot item show ${item.uid}\` 读取，再执行并维护状态。如果查询表明事项尚未创建，且请求仍有效，由你补建。`
  }
}

/** The owner's comment naming the question it replies to: written while the bot asked. */
function isAnswer(event: BotItemEventRecord): boolean {
  return event.kind === 'commented' && typeof event.data.answers === 'string'
}

function str(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

/** The bot request a comment from the bot that made an item for another bot travels as, to the
 *  item's chat. */
export function botItemMakerCommentMail(
  item: Pick<BotItemRecord, 'number' | 'title'>,
  makerName: string,
  commentText: string,
  images: readonly BotItemCommentImage[] = []
): { subject: string; body: string } {
  return {
    subject: `${makerName} commented (${itemName(item)})`,
    body: `${makerName} 为你新增了 ${itemName(item)}，并评论：
${fenceQuotedText(commentText)}${imagesNote(images, 0, false)}

操作前用 \`orca bot item show ${item.number}\` 核对；没有需要处理的变化时，用 ${BOT_QUIET_MARKER} 保持静默。`
  }
}
