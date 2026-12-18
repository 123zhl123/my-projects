import type { MatterCollectionConfig } from '../../shared/work-items/matter-collection-types'
import {
  buildMatterIdentitySummary,
  isMatterSourceFromMe,
  matchesMatterIdentityToken,
  textMentionsCurrentUser
} from '../../shared/work-items/matter-identity'
import type { CollectedMessage, MatterExtraction } from './matter-collection-store'
import { matterQuotedId } from './matter-message-references'

export type MatterGroupNoiseReason =
  | 'yi_xiao_lan'
  | 'bot_patrol'
  | 'group_pr_approval'
  | 'group_dima_creation'

type IdentityConfig = Pick<MatterCollectionConfig, 'profile' | 'identity'> | null | undefined

const YI_XIAO_LAN_SENDER_PATTERN = /^易小蓝(?:$|[\s（(【\[_-]|机器人|助手|bot)/i
const BOT_LIKE_SENDER_PATTERN =
  /^(?:poolab|易小蓝.*|.*(?:机器人|巡检|播报|小助手|通知\s*bot|告警\s*bot|review\s*bot))$/i
const PATROL_HEADER_PATTERN = /(?:五仓库)?每日代码变更\s*Review\s*结论/i
const BOT_PATROL_CONTENT_PATTERN =
  /(?:每日代码变更|代码变更\s*Review\s*结论|自动巡检|每日巡检|定时巡检|巡检结论|巡检报告|自动(?:上线|发布|回退)播报)/i

const PR_URL_PATTERN =
  /https?:\/\/[^\s)）>]+?\/(?:pull_requests|merge_requests|pulls|pull)\/\d+/i
const PR_REF_PATTERN = /\b(?:PR|MR)\s*#\d+\b/i
const LEADING_MENTION_PATTERN = /^\s*@([^\s@，,。；;：:]+)\s*/
const PR_APPROVE_ACTION_PATTERN =
  /(?:^|[\s，,：:])(?:请|帮忙|帮我|麻烦)?(?:approve|lgtm|merge|审批(?:通过)?|批准(?:并?合并)?|同意合并|合一下|合并(?:一下)?|批一下)(?:$|[\s，,。；;：:!/])/i
const PR_RECEIPT_STATUS_PATTERN =
  /(?:已批准并合并|已批准|已审批通过|已通过审批|审批通过并合并|已合并完成|已合入|合并完成|approved\s+and\s+merged|has\s+been\s+merged|merged\s+successfully)/i
const BOT_CLOUD_HOST_SIGNATURE_PATTERN = /来自\s+\S+\s+的云主机/i

const DIMA_CREATE_VERB_PATTERN =
  /(?:建立|创建|新建|建|开|提|录入)(?:一个|个|一条|条|下|一下)?\s*dima(?:\s*(?:需求|任务|缺陷|单|工单|工作项))?/i
const DIMA_WORKITEM_URL_PATTERN = /https?:\/\/project\.alipay\.com\/workItem[^\s)）>]*/i
const DIMA_RECEIPT_HEAD_PATTERN =
  /(?:(?:已)?创建\s*DIMA\s*(?:需求|任务|缺陷|工作项|单)|DIMA\s*(?:需求|任务|缺陷|工作项|单)\s*(?:已)?创建|创建\s*DIMA\s*成功|DIMA\s*建单成功)/i
const DIMA_RECEIPT_META_PATTERN =
  /(?:工作项链接|负责人(?:记给|记为|为|是|[：:])|极简技改模板|优先级[高中低])/i
const SHORT_RECEIPT_ACK_PATTERN =
  /(?:搞定|已批准|已审批|已合并|已通过|已创建|建单成功|创建成功|✓|✅|\bdone\b|\bapproved\b|\bmerged\b)/i

const EXPLICIT_ASSIGNEE_PATTERNS = [
  /(?:负责人|指派人|经办人|处理人|开发负责人|归属人)(?:记给|记为|指派给|分配给|为|是|[：:\s]+)\s*([^\s，,。；;、（）()【】\[\]]{1,20})/g,
  /(?:指派给|分配给|交给|由)\s*([^\s，,。；;、（）()【】\[\]]{1,16})\s*(?:负责|开发|跟进|处理|承接)/g
]
const GENERIC_ASSIGNEE_WORDS = new Set([
  '本人',
  '自己',
  '我',
  '团队',
  '大家',
  '研发',
  '前端',
  '后端',
  '同学',
  '同事',
  '两位前端同学',
  '业务方'
])

function splitMessageExcerpt(excerpt: string): { body: string; quotedContent: string } {
  const normalized = excerpt.replace(/\r\n?/g, '\n')
  const marker = '\n引用消息：'
  const index = normalized.indexOf(marker)
  if (index === -1) {
    return { body: normalized.trim(), quotedContent: '' }
  }
  const body = normalized.slice(0, index).trim()
  const rawQuote = normalized.slice(index + marker.length).trim()
  try {
    const parsed = JSON.parse(rawQuote) as Record<string, unknown>
    const content = parsed.content ?? parsed.text ?? parsed.body
    return {
      body,
      quotedContent: typeof content === 'string' ? content.trim() : rawQuote
    }
  } catch {
    return { body, quotedContent: rawQuote }
  }
}

function isMentionTargetingCurrentUser(mention: string, config: IdentityConfig): boolean {
  if (!mention || !config) {
    return false
  }
  const summary = buildMatterIdentitySummary(config.profile, config.identity)
  const lowered = mention.trim().toLocaleLowerCase()
  return (
    summary.names.some((name) => name.toLocaleLowerCase() === lowered) ||
    summary.userIds.some((userId) => userId.toLocaleLowerCase() === lowered)
  )
}

function isPrApprovalCommandText(text: string): boolean {
  if (!text) {
    return false
  }
  const hasPrRef = PR_URL_PATTERN.test(text) || PR_REF_PATTERN.test(text)
  if (!hasPrRef) {
    return false
  }
  const mentionMatch = LEADING_MENTION_PATTERN.exec(text)
  const remainder = mentionMatch ? text.slice(mentionMatch[0].length).trim() : text.trim()
  if (mentionMatch && PR_APPROVE_ACTION_PATTERN.test(remainder)) {
    return true
  }
  const stripped = remainder
    .replace(PR_URL_PATTERN, ' ')
    .replace(PR_REF_PATTERN, ' ')
    .replace(/@[^\s@，,。；;：:]+/g, ' ')
    .replace(/[，,。；;：:!！?？、~～()（）\[\]【】\s]+/g, ' ')
    .trim()
  if (
    stripped.length > 0 &&
    stripped.length <= 24 &&
    /^(?:请|帮忙|帮我|麻烦)?\s*(?:approve|lgtm|merge|审批(?:通过)?|批准(?:并?合并)?|同意合并|合并(?:一下)?|合一下|批一下|通过一下)$/i.test(
      stripped
    )
  ) {
    return true
  }
  return false
}

function isPrApprovalReceiptText(body: string, senderName: string): boolean {
  if (!body) {
    return false
  }
  const hasPrRef = PR_URL_PATTERN.test(body) || PR_REF_PATTERN.test(body)
  if (hasPrRef && PR_RECEIPT_STATUS_PATTERN.test(body)) {
    return true
  }
  if (
    (BOT_LIKE_SENDER_PATTERN.test(senderName.trim()) || BOT_CLOUD_HOST_SIGNATURE_PATTERN.test(body)) &&
    hasPrRef &&
    (PR_APPROVE_ACTION_PATTERN.test(body) || SHORT_RECEIPT_ACK_PATTERN.test(body))
  ) {
    return true
  }
  return false
}

function isDimaCreationCommandText(text: string, config: IdentityConfig): boolean {
  if (!text || !DIMA_CREATE_VERB_PATTERN.test(text)) {
    return false
  }
  const mentionMatch = LEADING_MENTION_PATTERN.exec(text)
  if (mentionMatch?.[1]) {
    if (isMentionTargetingCurrentUser(mentionMatch[1], config)) {
      return false
    }
    return true
  }
  if (/@(?:poolab|dima|机器人|助手)\b/i.test(text) || /\bpoolab\b/i.test(text)) {
    return true
  }
  return false
}

function isDimaCreationReceiptText(body: string, senderName: string): boolean {
  if (!body) {
    return false
  }
  const isBotSender =
    BOT_LIKE_SENDER_PATTERN.test(senderName.trim()) || BOT_CLOUD_HOST_SIGNATURE_PATTERN.test(body)
  if (
    DIMA_RECEIPT_HEAD_PATTERN.test(body) &&
    (DIMA_WORKITEM_URL_PATTERN.test(body) || DIMA_RECEIPT_META_PATTERN.test(body) || isBotSender)
  ) {
    return true
  }
  if (
    DIMA_WORKITEM_URL_PATTERN.test(body) &&
    (DIMA_RECEIPT_META_PATTERN.test(body) || DIMA_CREATE_VERB_PATTERN.test(body) || isBotSender)
  ) {
    return true
  }
  return false
}

export function classifyMatterGroupNoise(
  message: Pick<CollectedMessage, 'kind' | 'senderName' | 'excerpt' | 'quotedMessageId'>,
  options: {
    config?: IdentityConfig
    quotedMessage?: Pick<CollectedMessage, 'kind' | 'senderName' | 'excerpt' | 'quotedMessageId'>
  } = {}
): MatterGroupNoiseReason | null {
  if (message.kind !== 'group') {
    return null
  }
  const senderName = message.senderName.trim()
  const { body, quotedContent } = splitMessageExcerpt(message.excerpt)

  if (YI_XIAO_LAN_SENDER_PATTERN.test(senderName)) {
    return 'yi_xiao_lan'
  }
  if (
    PATROL_HEADER_PATTERN.test(body) ||
    (BOT_LIKE_SENDER_PATTERN.test(senderName) && BOT_PATROL_CONTENT_PATTERN.test(body))
  ) {
    return 'bot_patrol'
  }

  if (isPrApprovalCommandText(body) || isPrApprovalReceiptText(body, senderName)) {
    return 'group_pr_approval'
  }
  if (isDimaCreationCommandText(body, options.config) || isDimaCreationReceiptText(body, senderName)) {
    return 'group_dima_creation'
  }

  // Check if this message is a bot receipt quoting/replying to a filtered PR/DIMA command.
  const quotedText = options.quotedMessage
    ? splitMessageExcerpt(options.quotedMessage.excerpt).body
    : quotedContent
  if (quotedText) {
    const isReceiptLike =
      BOT_LIKE_SENDER_PATTERN.test(senderName) ||
      BOT_CLOUD_HOST_SIGNATURE_PATTERN.test(body) ||
      SHORT_RECEIPT_ACK_PATTERN.test(body)
    if (isReceiptLike && isPrApprovalCommandText(quotedText)) {
      return 'group_pr_approval'
    }
    if (
      isReceiptLike &&
      (isDimaCreationCommandText(quotedText, options.config) ||
        DIMA_WORKITEM_URL_PATTERN.test(body))
    ) {
      return 'group_dima_creation'
    }
  }

  return null
}

export function partitionMatterBatchByNoise(
  batch: CollectedMessage[],
  context: CollectedMessage[],
  config?: IdentityConfig
): {
  kept: CollectedMessage[]
  ignored: CollectedMessage[]
  reasons: Map<string, MatterGroupNoiseReason>
} {
  const byMessageId = new Map<string, CollectedMessage>()
  for (const row of [...context, ...batch]) {
    byMessageId.set(`${row.conversationId}\0${row.messageId}`, row)
  }
  const kept: CollectedMessage[] = []
  const ignored: CollectedMessage[] = []
  const reasons = new Map<string, MatterGroupNoiseReason>()

  for (const message of batch) {
    const quotedId = matterQuotedId(message)
    const quotedMessage = quotedId
      ? byMessageId.get(`${message.conversationId}\0${quotedId}`)
      : undefined
    const reason = classifyMatterGroupNoise(message, { config, quotedMessage })
    if (reason) {
      ignored.push(message)
      reasons.set(message.key, reason)
    } else {
      kept.push(message)
    }
  }
  return { kept, ignored, reasons }
}

export function filterMatterContextNoise(
  context: CollectedMessage[],
  preservedKeys: ReadonlySet<string>,
  config?: IdentityConfig
): CollectedMessage[] {
  const byMessageId = new Map<string, CollectedMessage>()
  for (const row of context) {
    byMessageId.set(`${row.conversationId}\0${row.messageId}`, row)
  }
  return context.filter((message) => {
    if (preservedKeys.has(message.key)) {
      return true
    }
    const quotedId = matterQuotedId(message)
    const quotedMessage = quotedId
      ? byMessageId.get(`${message.conversationId}\0${quotedId}`)
      : undefined
    return classifyMatterGroupNoise(message, { config, quotedMessage }) === null
  })
}

function extractExplicitAssignees(text: string): string[] {
  const assignees: string[] = []
  for (const pattern of EXPLICIT_ASSIGNEE_PATTERNS) {
    pattern.lastIndex = 0
    for (const match of text.matchAll(pattern)) {
      const candidate = match[1]?.trim()
      if (candidate && !GENERIC_ASSIGNEE_WORDS.has(candidate)) {
        assignees.push(candidate)
      }
    }
  }
  return assignees
}

function isAssigneeCurrentUser(assignee: string, config: IdentityConfig): boolean {
  if (!config) {
    return false
  }
  const summary = buildMatterIdentitySummary(config.profile, config.identity)
  return (
    summary.names.some((name) => matchesMatterIdentityToken(assignee, name)) ||
    summary.userIds.some((userId) => matchesMatterIdentityToken(assignee, userId))
  )
}

export function filterMisattributedFeatureExtractions(
  decisions: MatterExtraction[],
  evidence: readonly CollectedMessage[],
  config?: IdentityConfig
): MatterExtraction[] {
  const byKey = new Map(evidence.map((message) => [message.key, message]))
  const summary = buildMatterIdentitySummary(config?.profile, config?.identity)
  const hasConcreteIdentity = summary.names.length > 0 || summary.userIds.length > 0

  return decisions.filter((decision) => {
    if (decision.category !== 'feature' || decision.existingId) {
      return true
    }
    const sources = decision.sourceKeys
      .map((key) => byKey.get(key))
      .filter((source): source is CollectedMessage => Boolean(source))
    if (sources.length === 0 || sources.some((source) => source.kind === 'direct')) {
      return true
    }
    if (sources.some((source) => isMatterSourceFromMe(source, config))) {
      return true
    }
    const combinedText = [
      decision.title ?? '',
      decision.content,
      ...(decision.people ?? []),
      ...sources.map((source) => source.excerpt)
    ].join('\n')
    if (hasConcreteIdentity && textMentionsCurrentUser(combinedText, config)) {
      return true
    }
    if (!hasConcreteIdentity && /(?:本人|@我)/.test(combinedText)) {
      return true
    }
    const assignees = extractExplicitAssignees(combinedText)
    if (assignees.length > 0 && !assignees.some((name) => isAssigneeCurrentUser(name, config))) {
      return false
    }
    return true
  })
}
