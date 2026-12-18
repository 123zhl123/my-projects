import { createHash } from 'node:crypto'
import { runProcess } from '@orca/process-host'
import { resolveCommandOnLocalPath } from '../ipc/command-path/command-path-resolver'
import {
  hydrateShellPath,
  mergePathSegments
} from '../startup/shell-environment/hydrate-shell-path'
import type {
  MatterEvidenceAttachment,
  MatterFileSource,
  MatterSource
} from '../../shared/work-items/matter-collection-types'
import type { CollectedMessage } from './matter-collection-store'

export async function resolveMatterDwsCommand(): Promise<string | null> {
  const executable =
    (await resolveCommandOnLocalPath('dws')) ?? (await resolveCommandOnLocalPath('antdws'))
  if (executable) {
    return executable
  }
  try {
    const result = await hydrateShellPath()
    if (result.ok) {
      mergePathSegments(result.segments)
    }
  } catch (error) {
    console.warn('[matter-collection] Shell PATH hydration failed:', error)
  }
  return (await resolveCommandOnLocalPath('dws')) ?? (await resolveCommandOnLocalPath('antdws'))
}

export function dwsRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}
function string(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export function unwrapDws(value: unknown): unknown {
  const raw = dwsRecord(value)
  if (raw.success === false || raw.ok === false || raw.error || raw.errorCode) {
    throw new Error(string(raw.errorMsg) || string(raw.message) || 'DWS 读取失败，请检查账号和权限')
  }
  const data = raw.result ?? raw.data ?? value
  const result = dwsRecord(data)
  if (
    result.partial ||
    result.truncated ||
    result.complete === false ||
    Number(result.failedCount) > 0 ||
    Number(result.decryptFailedCount) > 0
  ) {
    throw new Error('DWS 只返回了部分内容，进度已保留，请重试')
  }
  return data
}

export async function readCollectionDws(
  profile: string,
  args: string[],
  signal?: AbortSignal
): Promise<unknown> {
  const executable = await resolveMatterDwsCommand()
  if (!executable) {
    throw new Error('未找到 DWS，请先安装并登录')
  }
  const result = await runProcess({
    program: executable,
    args: [...(profile ? ['--profile', profile] : []), ...args, '--format', 'json'],
    timeoutMs: 45000,
    maxOutputBytes: 12 * 1024 * 1024,
    killOnOutputLimit: true,
    signal
  })
  signal?.throwIfAborted()
  if (result.timedOut) {
    throw new Error('DWS 读取超时，进度已保留')
  }
  if (result.code !== 0 || result.outputTruncated) {
    throw new Error(
      `DWS 读取失败：${result.stderr.trim().slice(0, 600) || '请检查账号、网络和会话权限'}`
    )
  }
  return unwrapDws(JSON.parse(result.stdout))
}

function normalizeMatterAttachments(raw: Record<string, unknown>): MatterEvidenceAttachment[] {
  const candidates = [raw.resources, raw.attachments, raw.files].find(Array.isArray)
  if (!Array.isArray(candidates)) {
    return []
  }
  const seen = new Set<string>()
  const attachments: MatterEvidenceAttachment[] = []
  for (const entry of candidates) {
    const item = dwsRecord(entry)
    const resourceId = (
      string(item.resourceId) ||
      string(item.fileId) ||
      string(item.dentryUuid) ||
      string(item.mediaId)
    ).trim()
    if (!resourceId) {
      continue
    }
    const idType = string(item.resourceIdType).trim().toLowerCase()
    const resourceType = (string(item.resourceType) || string(item.type)).trim().toLowerCase()
    const commandHint = string(item.downloadCommand).toLowerCase()
    let source: MatterFileSource | null = null
    if (
      idType === 'fileid' ||
      idType === 'dentryuuid' ||
      string(item.fileId) ||
      string(item.dentryUuid) ||
      commandHint.includes('drive download')
    ) {
      source = 'drive'
    } else if (
      idType === 'mediaid' ||
      string(item.mediaId) ||
      commandHint.includes('download-media')
    ) {
      source = 'media'
    } else if (resourceType === 'file') {
      source = 'drive'
    }
    if (!source) {
      continue
    }
    const kind: MatterEvidenceAttachment['kind'] =
      resourceType === 'image' || resourceType === 'picture'
        ? 'image'
        : resourceType === 'video'
          ? 'video'
          : resourceType === 'audio' || resourceType === 'voice'
            ? 'audio'
            : 'file'
    const dedupeKey = `${source}\0${resourceId}`
    if (seen.has(dedupeKey)) {
      continue
    }
    seen.add(dedupeKey)
    const name = (string(item.fileName) || string(item.name) || string(item.title)).trim()
    const spaceId = (string(item.spaceId) || string(item.space_id)).trim()
    const url = string(item.url).trim()
    attachments.push({
      kind,
      source,
      resourceId,
      ...(name ? { name } : {}),
      ...(spaceId ? { spaceId } : {}),
      ...(url.startsWith('https://') ? { url } : {})
    })
  }
  return attachments
}

export function normalizeMatterMessage(
  value: unknown,
  source: MatterSource,
  profile: string
): CollectedMessage {
  if (source.kind === 'todo') {
    throw new Error('待办必须通过独立待办采集链路读取')
  }
  const raw = dwsRecord(value)
  const conversationId = string(raw.openConversationId ?? raw.conversation_id) || source.id
  if (conversationId !== source.id) {
    throw new Error('消息所属会话与所选来源不匹配')
  }
  const messageId = string(raw.openMessageId ?? raw.message_id ?? raw.messageId)
  if (!messageId) {
    throw new Error('消息缺少来源 ID，进度已保留')
  }
  const time = raw.createTime ?? raw.create_time ?? raw.event_time ?? raw.timestamp
  const numeric =
    typeof time === 'number' ? time : /^\d+$/.test(String(time)) ? Number(time) : Number.NaN
  const sentAt = Number.isFinite(numeric)
    ? numeric < 1e11
      ? numeric * 1000
      : numeric
    : Date.parse(
        /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(String(time))
          ? `${String(time).replace(' ', 'T')}+08:00`
          : String(time)
      )
  if (!Number.isFinite(sentAt) || sentAt <= 0) {
    throw new Error('消息缺少有效时间，进度已保留')
  }
  const content = raw.content ?? raw.text ?? raw.body
  const quote = raw.quotedMessage ?? raw.quoted_message
  const excerpt = [
    typeof content === 'string' ? content : content ? JSON.stringify(content) : '[非文本消息]',
    quote ? `引用消息：${JSON.stringify(quote)}` : ''
  ]
    .filter(Boolean)
    .join('\n')
  if (excerpt.length > 100000) {
    throw new Error('单条消息过长，请缩小范围后重试')
  }
  const sender = raw.senderName ?? raw.sender
  const senderRecord = dwsRecord(sender)
  const senderUserId = (
    string(raw.senderUserId) ||
    string(raw.sender_user_id) ||
    string(raw.senderStaffId) ||
    string(raw.sender_staff_id) ||
    string(senderRecord.userId) ||
    string(senderRecord.staffId) ||
    string(raw.sender_open_dingtalk_id)
  ).trim()
  const attachments = normalizeMatterAttachments(raw)
  return {
    profile,
    kind: source.kind,
    key: createHash('sha256')
      .update(JSON.stringify([profile, conversationId, messageId]))
      .digest('hex'),
    conversationId,
    conversationName: source.name,
    messageId,
    sentAt,
    excerpt,
    ...(typeof dwsRecord(quote).openMessageId === 'string'
      ? { quotedMessageId: String(dwsRecord(quote).openMessageId) }
      : {}),
    senderName:
      typeof sender === 'string'
        ? sender
        : string(senderRecord.displayName) || string(raw.sender_open_dingtalk_id),
    ...(senderUserId ? { senderUserId } : {}),
    ...(typeof raw.messageUrl === 'string' && raw.messageUrl.startsWith('https://')
      ? { url: raw.messageUrl }
      : {}),
    ...(attachments.length > 0 ? { attachments } : {})
  }
}

export async function assertMatterProfileAuthenticated(profile: string): Promise<void> {
  if (!profile) {
    return
  }
  const account = dwsRecord(await readCollectionDws(profile, ['auth', 'status']))
  if (!account.authenticated || `${account.corp_id}:${account.user_id}` !== profile) {
    throw new Error('DWS 账号不匹配或未登录')
  }
}

export function matterDwsTime(timestamp: number): string {
  return new Date(timestamp + 8 * 3600000).toISOString().replace('Z', '+08:00')
}

export async function searchMatterSources(
  profile: string,
  kind: 'group' | 'direct',
  query: string
): Promise<MatterSource[]> {
  const data = await readCollectionDws(
    profile,
    kind === 'group'
      ? ['chat', 'search', '--query', query, '--limit', '100']
      : ['aisearch', 'person', '--keyword', query, '--dimension', 'name']
  )
  const rows = kind === 'direct' ? data : dwsRecord(data).groups
  if (!Array.isArray(rows)) {
    throw new Error('DWS 来源列表格式无法识别')
  }
  return Promise.all(
    rows.map(async (value) => {
      const row = dwsRecord(value)
      const userId = string(row.userId)
      if (kind === 'direct' && !userId) {
        throw new Error('联系人没有返回 userId')
      }
      const info =
        kind === 'direct'
          ? dwsRecord(
              dwsRecord(
                await readCollectionDws(profile, ['chat', 'conversation-info', '--user', userId])
              ).conversationInfo
            )
          : row
      const id = string(info.openConversationId)
      if (!id) {
        throw new Error('会话缺少 openConversationId')
      }
      const name = string(row.title) || string(info.title) || query
      return {
        id,
        name,
        kind,
        ...(userId ? { userId } : {}),
        scheduled: true,
        realtime: kind === 'group',
        collectionMode: kind === 'group' ? 'all_useful' : 'personal_only'
      }
    })
  )
}
