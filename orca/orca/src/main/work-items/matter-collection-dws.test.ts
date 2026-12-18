import { expect, it } from 'vitest'
import { matterDwsTime, normalizeMatterMessage, unwrapDws } from './matter-collection-dws'
import { detectMatterImageMime, formatMatterMediaDownloadError } from './matter-collection-media'
import type { MatterSource } from '../../shared/work-items/matter-collection-types'

it('maps history and mention events to the same source identity and rejects partial or mismatched data', () => {
  const boundary = Date.parse('2026-11-30T14:00:00+08:00')
  expect(matterDwsTime(boundary)).toBe('2026-11-30T14:00:00.000+08:00')
  expect(Date.parse(matterDwsTime(boundary))).toBe(boundary)
  const source: MatterSource = {
    id: 'cid-original',
    name: '开发群',
    kind: 'group',
    scheduled: true,
    realtime: true
  }
  const history = {
    openConversationId: source.id,
    openMessageId: 'msg-original',
    sender: '同事',
    createTime: '2026-11-30 14:35:23',
    content: '初离，上线前提醒我。'
  }
  const live = {
    conversation_id: source.id,
    message_id: 'msg-original',
    sender: '同事',
    event_time: 1796020523000,
    content: history.content
  }
  for (const userId of ['446055', 'WB001234', '000123']) {
    const profile = `corp:${userId}`
    const normalizedLive = normalizeMatterMessage(
      { ...live, sender_user_id: userId },
      source,
      profile
    )
    const normalizedHistory = normalizeMatterMessage(
      { ...history, senderUserId: userId },
      source,
      profile
    )
    expect(normalizedLive.key).toBe(normalizedHistory.key)
    expect(normalizedHistory.profile).toBe(profile)
    expect(normalizedHistory.senderUserId).toBe(userId)
    expect(normalizedLive.senderUserId).toBe(userId)
  }
  expect(normalizeMatterMessage(history, source, 'corp:000123').sentAt).toBe(
    Date.parse('2026-11-30T14:35:23+08:00')
  )
  expect(() =>
    normalizeMatterMessage({ ...history, openConversationId: 'other' }, source, 'corp:000123')
  ).toThrow('不匹配')
  expect(() =>
    normalizeMatterMessage({ ...history, createTime: 'invalid' }, source, 'corp:000123')
  ).toThrow('有效时间')
  expect(() => unwrapDws({ success: true, result: { partial: true, messages: [] } })).toThrow(
    '部分内容'
  )
  expect(() => unwrapDws({ success: false, errorMsg: '没有读取权限' })).toThrow('没有读取权限')

  const withFileResource = normalizeMatterMessage(
    {
      openConversationId: source.id,
      openMessageId: 'msg-file-1',
      sender: '初离',
      createTime: '2026-12-02 11:13:49',
      content:
        '[文件] dws-ant.zip fileId: GZLxjv9VGQGllDRrIqD6bjBz86EDybno 注意：如需下载使用dws drive download命令下载',
      resources: [
        {
          downloadCommand: '注意：如需下载使用dws drive download命令下载',
          resourceId: 'GZLxjv9VGQGllDRrIqD6bjBz86EDybno',
          resourceIdType: 'fileId',
          resourceType: 'file',
          url: 'https://alidocs.dingtalk.com/i/nodes/GZLxjv9VGQGllDRrIqD6bjBz86EDybno'
        }
      ]
    },
    source,
    'corp:446055'
  )
  expect(withFileResource.attachments).toEqual([
    {
      kind: 'file',
      source: 'drive',
      resourceId: 'GZLxjv9VGQGllDRrIqD6bjBz86EDybno',
      url: 'https://alidocs.dingtalk.com/i/nodes/GZLxjv9VGQGllDRrIqD6bjBz86EDybno'
    }
  ])
})

it('detects allowed image magic headers and rejects non-image payloads', () => {
  expect(
    detectMatterImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ).toEqual({ mimeType: 'image/png', ext: 'png' })
  expect(detectMatterImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toEqual({
    mimeType: 'image/jpeg',
    ext: 'jpg'
  })
  expect(detectMatterImageMime(Buffer.from('GIF89a0000'))).toEqual({
    mimeType: 'image/gif',
    ext: 'gif'
  })
  expect(detectMatterImageMime(Buffer.from('RIFF1234WEBP'))).toEqual({
    mimeType: 'image/webp',
    ext: 'webp'
  })
  expect(detectMatterImageMime(Buffer.from('<svg><script>alert(1)</script></svg>'))).toBeNull()
  expect(detectMatterImageMime(Buffer.from('<html>error</html>'))).toBeNull()
  expect(
    formatMatterMediaDownloadError(
      JSON.stringify({
        error: {
          server_error_code: 'NO_PERMISSION',
          message: '[AUTH_PERMISSION_DENIED] Permission denied'
        }
      })
    )
  ).toBe('无权限下载该图片（可能已过期或无访问权限）')
})
