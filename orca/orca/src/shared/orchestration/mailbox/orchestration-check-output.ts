import {
  formatReportFollowUpLine,
  type ReportFollowUpAction
} from './orchestration-report-follow-up'
import { formatBotItemReportHint, type BotItemReportFact } from '../../bots/bot-item-report-hint'
import { ORCHESTRATION_LEGACY_RUN_ID } from '../orchestration-rpc-contract'
import { escapeTerminalControlCharacters } from '../../terminal/output/terminal-control-character-escape'

export type OrchestrationMessageSummary = {
  id: string
  run_id?: string
  delivery_contract?: 'legacy_direct' | 'current_delivery' | 'audit_only'
  from_handle: string
  to_handle?: string
  subject?: string
  type?: string
  body?: string
  payload?: string | null
  priority?: string
  read?: number
  follow_up?: ReportFollowUpAction
  /** The open item a finished worker was started for, as the host read it for this check. */
  for_item?: BotItemReportFact
}

export type LegacyCompatibilityResult = {
  recovery?: boolean
  readOnly?: boolean
  ackMessageIds?: string[]
  answerAcknowledgement?: {
    questionId: string
    answerMessageId: string
  }
  currentDelivery?: {
    runId: string
    checkCommand: string
    ackCommand: string
  }
  resumeRequired?: boolean
  resumeCommand?: string
}

export type OrchestrationCheckOutput = {
  messages: OrchestrationMessageSummary[]
  count: number
  formatted?: string
  deliveryId?: string | null
  // Older runtimes omit it and replay the batch until an explicit --ack.
  deliveryAcknowledged?: boolean
  acknowledged?: string | null
  timedOut?: boolean
  cancelled?: boolean
  connectionLost?: boolean
  legacyCompatibility?: LegacyCompatibilityResult
}

export function formatMessageReadOnlyTag(
  message: OrchestrationMessageSummary,
  legacyCompatibilityActive = false
): string {
  return isLegacyReadOnlyMessage(message, legacyCompatibilityActive) ? ' [legacy, read-only]' : ''
}

export function isLegacyReadOnlyMessage(
  message: OrchestrationMessageSummary,
  legacyCompatibilityActive = false
): boolean {
  return (
    message.run_id === ORCHESTRATION_LEGACY_RUN_ID ||
    (message.delivery_contract === 'legacy_direct' && !legacyCompatibilityActive) ||
    message.delivery_contract === 'audit_only'
  )
}

export function formatOrchestrationCheckText(
  result: OrchestrationCheckOutput,
  checkedTerminal: string
): string {
  const prepared = prepareOrchestrationCheckOutput(
    result,
    checkedTerminal,
    result.formatted !== undefined
  )
  const compatibilityActive = Boolean(
    prepared.legacyCompatibility && !prepared.legacyCompatibility.readOnly
  )
  const legacyHeader = prepared.legacyCompatibility
    ? prepared.legacyCompatibility.readOnly
      ? '[旧版只读]\n'
      : prepared.legacyCompatibility.recovery
        ? '[旧版恢复重放，可能已阅读]\n'
        : '[旧版兼容]\n'
    : ''
  const deliveryNotice =
    formatCurrentDeliveryNotice(prepared.legacyCompatibility?.currentDelivery) +
    (prepared.deliveryAcknowledged !== true
      ? formatUnacknowledgedDeliveryNotice(prepared.deliveryId)
      : '')
  if (prepared.formatted) {
    return `${legacyHeader}${prepared.deliveryId ? `批次 ${prepared.deliveryId}\n` : ''}${prepared.formatted}${deliveryNotice}`
  }
  if (prepared.count === 0) {
    if (prepared.timedOut) {
      return `${legacyHeader}等待超时，未消费任何消息。${deliveryNotice}`
    }
    if (prepared.cancelled) {
      const cancelled = prepared.connectionLost
        ? '连接关闭，等待已取消，未消费任何消息。'
        : '等待已取消，未消费任何消息。'
      return `${legacyHeader}${cancelled}${deliveryNotice}`
    }
    const empty = prepared.acknowledged ? `已确认 ${prepared.acknowledged}。` : '没有消息。'
    return `${legacyHeader}${empty}${deliveryNotice}`
  }
  // Current hosts acknowledge the batch on read, so plain text must carry every body and payload.
  const rendered = formatLegacyAwareCheckMessages(
    prepared.messages,
    checkedTerminal,
    compatibilityActive
  )
  const output = prepared.deliveryId ? `批次 ${prepared.deliveryId}\n${rendered}` : rendered
  return `${legacyHeader}${output}${deliveryNotice}`
}

export function formatUnacknowledgedDeliveryNotice(deliveryId: string | null | undefined): string {
  return deliveryId
    ? `
此工作台版本不会自动确认批次。处理所有消息后，请加 --ack ${deliveryId} 重新执行此检查。`
    : ''
}

export function prepareOrchestrationCheckOutput<T extends OrchestrationCheckOutput>(
  result: T,
  checkedTerminal: string,
  formattedRequested: boolean
): T {
  const compatibilityActive = Boolean(
    result.legacyCompatibility && !result.legacyCompatibility.readOnly
  )
  if (
    !formattedRequested ||
    !result.messages.some((message) => isLegacyReadOnlyMessage(message, compatibilityActive))
  ) {
    return result
  }
  return {
    ...result,
    formatted: formatLegacyAwareCheckMessages(result.messages, checkedTerminal, compatibilityActive)
  }
}

function formatMessagePriorityTag(message: OrchestrationMessageSummary): string {
  return message.priority === 'urgent' ? ' [URGENT]' : message.priority === 'high' ? ' [HIGH]' : ''
}

function formatQuotedMessageField(label: string, value?: string): string {
  return `[${label}]\n${escapeTerminalControlCharacters(value ?? '')
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n')}`
}

function formatLegacyAwareCheckMessages(
  messages: OrchestrationMessageSummary[],
  checkedTerminal: string,
  legacyCompatibilityActive = false
): string {
  return messages
    .map((message) => {
      const legacyReadOnly = isLegacyReadOnlyMessage(message, legacyCompatibilityActive)
      const lines = [
        `${message.id}${formatMessageReadOnlyTag(message, legacyCompatibilityActive)}${formatMessagePriorityTag(message)} [${message.type ?? 'status'}] from=${message.from_handle}`,
        formatQuotedMessageField('subject', message.subject)
      ]
      if (legacyReadOnly) {
        lines.push('[仅供查看：无法回复或确认接收。]')
      }
      if (message.body) {
        lines.push(formatQuotedMessageField('body', message.body))
      }
      if (message.payload) {
        lines.push(formatQuotedMessageField('payload', message.payload))
      }
      if (!legacyReadOnly && message.follow_up) {
        lines.push(`[${formatReportFollowUpLine(message.follow_up)}]`)
      } else if (!legacyReadOnly) {
        const replyTarget = message.to_handle ?? checkedTerminal
        const replyFrom =
          replyTarget.startsWith('run:') || replyTarget.startsWith('dispatch:')
            ? ''
            : ` --from ${replyTarget}`
        lines.push(`[回复：orca orchestration reply --id ${message.id}${replyFrom} --body "..."]`)
      }
      if (!legacyReadOnly && message.for_item) {
        lines.push(
          `[${escapeTerminalControlCharacters(formatBotItemReportHint(message.for_item))}]`
        )
      }
      return lines.join('\n')
    })
    .join('\n\n')
}

function formatCurrentDeliveryNotice(
  delivery: LegacyCompatibilityResult['currentDelivery']
): string {
  if (!delivery) {
    return ''
  }
  return (
    `
[当前运行有待收消息]
` +
    `读取：${delivery.checkCommand}\n` +
    `随后确认输出的批次 ID：${delivery.ackCommand}`
  )
}
