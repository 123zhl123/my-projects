import type { MatterSource } from '../../shared/work-items/matter-collection-types'
import type { CollectedMessage } from './matter-collection-store'
import {
  dwsRecord,
  matterDwsTime,
  normalizeMatterMessage,
  readCollectionDws
} from './matter-collection-dws'

export async function readMatterWindow(
  profile: string,
  source: MatterSource,
  from: number,
  until: number,
  receive: (messages: CollectedMessage[]) => void,
  signal: AbortSignal
): Promise<void> {
  if (source.kind === 'todo') {
    throw new Error('待办不使用聊天历史查询')
  }
  if (!source.scheduled && source.realtime) {
    return readMentionWindow(profile, source, from, until, receive, signal)
  }
  if (source.kind === 'direct' && !source.userId) {
    throw new Error('私聊缺少联系人 userId，请重新添加来源')
  }
  let boundary = Math.floor(from / 1000) * 1000
  for (let page = 0; page < 200; page++) {
    signal.throwIfAborted()
    const data = dwsRecord(
      await readCollectionDws(
        profile,
        [
          'chat',
          'message',
          'list',
          ...(source.kind === 'group' ? ['--group', source.id] : ['--user', source.userId!]),
          '--time',
          matterDwsTime(boundary).slice(0, 19).replace('T', ' '),
          '--direction',
          'newer',
          '--limit',
          '100'
        ],
        signal
      )
    )
    if (!Array.isArray(data.messages)) {
      throw new Error('DWS 消息格式无法识别，进度已保留')
    }
    const rows = data.messages.map((row) => normalizeMatterMessage(row, source, profile))
    receive(rows.filter((row) => row.sentAt >= from && row.sentAt <= until))
    if (rows.some((row) => row.sentAt > until) || data.hasMore === false) {
      return
    }
    const next = rows.reduce((value, row) => Math.max(value, row.sentAt), boundary)
    if (data.hasMore !== true || next <= boundary) {
      throw new Error('DWS 翻页时间没有推进，已保留消息和进度，请重试')
    }
    boundary = next
  }
  throw new Error('本次消息过多，已保存读取内容，请缩小时间范围或重试')
}

async function readMentionWindow(
  profile: string,
  source: MatterSource,
  from: number,
  until: number,
  receive: (messages: CollectedMessage[]) => void,
  signal: AbortSignal
): Promise<void> {
  let cursor = '0'
  const cursors = new Set<string>()
  for (let page = 0; page < 200; page++) {
    const data = dwsRecord(
      await readCollectionDws(
        profile,
        [
          'chat',
          'message',
          'list-mentions',
          '--group',
          source.id,
          '--start',
          matterDwsTime(from),
          '--end',
          matterDwsTime(until),
          '--limit',
          '100',
          '--cursor',
          cursor
        ],
        signal
      )
    )
    if (!Array.isArray(data.messages)) {
      throw new Error('DWS @ 消息格式无法识别，进度已保留')
    }
    receive(
      data.messages
        .map((row) => normalizeMatterMessage(row, source, profile))
        .filter((row) => row.sentAt >= from && row.sentAt <= until)
    )
    if (data.hasMore === false) {
      return
    }
    const next = typeof data.nextCursor === 'string' ? data.nextCursor : ''
    if (data.hasMore !== true || !next || next === cursor || cursors.has(next)) {
      throw new Error('DWS 未返回有效下一页，进度已保留')
    }
    cursors.add(cursor)
    cursor = next
  }
  throw new Error('本次 @ 消息过多，读取进度已保留')
}
