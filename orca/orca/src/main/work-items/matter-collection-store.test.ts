import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { hasStoredMatterMedia } from './matter-collection-media'
import { MatterCollectionStore, type CollectedMessage } from './matter-collection-store'

it('persists deduplication, deletion and account isolation without losing a failed extraction batch', () => {
  const directory = mkdtempSync(join(tmpdir(), 'matter-collection-'))
  const file = join(directory, 'matters.sqlite')
  const makeMessage = (userId: string): CollectedMessage => ({
    key: `message-${userId}`,
    profile: `corp:${userId}`,
    kind: 'direct',
    conversationId: `dm-${userId}`,
    conversationName: '私聊',
    messageId: 'original-message',
    senderName: '同事',
    sentAt: 1796010000000,
    excerpt: '发布前记得通知我。'
  })
  let store = new MatterCollectionStore(file)
  try {
    for (const userId of ['446055', 'WB001234', '000123']) {
      const message = makeMessage(userId)
      store.ingest([message, message])
      expect(store.pendingCount(message.profile)).toBe(1)
      expect(store.pending(message.profile)[0].profile).toBe(`corp:${userId}`)
      expect(() =>
        store.commitExtraction(
          message.profile,
          [message],
          [
            { content: '发布前通知对方', sourceKeys: [message.key] },
            { content: '无效事项', sourceKeys: ['unknown-source'] }
          ]
        )
      ).toThrow('本批之外')
      expect(store.items(message.profile)).toEqual([])
      expect(store.pendingCount(message.profile)).toBe(1)
      store.commitExtraction(
        message.profile,
        [message],
        [{ title: '发布前通知确认', content: '发布前通知对方', sourceKeys: [message.key] }]
      )
      const [item] = store.items(message.profile)
      expect(item.title).toBe('发布前通知确认')
      const edited = store.update(message.profile, {
        id: item.id,
        revision: 1,
        title: '发布前通知同事确认',
        content: '发布前通知同事确认'
      })
      expect(edited.title).toBe('发布前通知同事确认')
      expect(() =>
        store.update(message.profile, { id: item.id, revision: 1, status: 'confirmed' })
      ).toThrow('已更新')
      store.update(message.profile, { id: item.id, revision: edited.revision, deleted: true })
    }
    store.close()
    store = new MatterCollectionStore(file)
    const message = makeMessage('000123')
    const mediaMessage: CollectedMessage = {
      ...message,
      key: 'media-000123',
      messageId: 'msg-with-img',
      excerpt: '[图片消息](mediaId=@lQLP123)\n请核对截图'
    }
    store.ingest([message, mediaMessage])
    expect(
      hasStoredMatterMedia(
        store,
        mediaMessage.profile,
        mediaMessage.conversationId,
        'msg-with-img',
        '@lQLP123'
      )
    ).toBe(true)
    expect(
      hasStoredMatterMedia(
        store,
        'corp:123',
        mediaMessage.conversationId,
        'msg-with-img',
        '@lQLP123'
      )
    ).toBe(false)
    expect(
      hasStoredMatterMedia(
        store,
        mediaMessage.profile,
        mediaMessage.conversationId,
        'msg-with-img',
        '@other'
      )
    ).toBe(false)
    expect(store.pendingCount(message.profile)).toBe(1)
    store.commitExtraction(
      message.profile,
      [message],
      [{ content: '换一种说法的发布提醒', sourceKeys: [message.key] }]
    )
    const items = store.items(message.profile)
    expect(items).toHaveLength(1)
    expect(items[0].content).toBe('发布前通知同事确认')
    expect(items[0].deletedAt).toBeGreaterThan(0)
    expect(store.items('corp:123')).toEqual([])
  } finally {
    store.close()
    rmSync(directory, { recursive: true, force: true })
  }
})

it('persists categories and linked agent sessions without losing concurrent links', () => {
  const store = new MatterCollectionStore(':memory:')
  const profile = 'corp:WB001234'
  const msg: CollectedMessage = {
    key: 'msg-cat-1',
    profile,
    kind: 'group',
    conversationId: 'grp-1',
    conversationName: '技术交流群',
    messageId: 'm-cat-1',
    senderName: '蓬山',
    senderUserId: '000987',
    sentAt: 1796015000000,
    excerpt: '分享一篇 Turbopack 缓存架构分析文档'
  }
  try {
    store.ingest([msg])
    store.commitExtraction(
      profile,
      [msg],
      [
        {
          title: 'Turbopack 缓存架构分析',
          category: 'tech_share',
          content: '群内分享了 Turbopack 缓存设计要点。',
          people: ['蓬山'],
          sourceKeys: [msg.key]
        }
      ]
    )
    const [created] = store.items(profile)
    expect(created.category).toBe('tech_share')
    const recategorized = store.update(profile, {
      id: created.id,
      revision: created.revision,
      category: 'memo'
    })
    expect(recategorized.category).toBe('memo')
    const link = {
      id: 'link-bot-1',
      targetKind: 'bot' as const,
      hostId: 'local',
      targetId: 'bot-alpha',
      targetName: '架构助手',
      sessionId: 'sess-alpha-1',
      sessionTitle: 'Turbopack 缓存架构分析',
      model: 'GPT-5.3 Codex',
      reasoningEffort: 'High',
      createdAt: 1796016000000
    }
    // Link-only append succeeds even with an earlier revision and deduplicates by id
    const linked = store.update(profile, {
      id: created.id,
      revision: created.revision,
      appendLinkedSession: link
    })
    expect(linked.linkedSessions).toEqual([link])
    const deduped = store.update(profile, {
      id: created.id,
      revision: linked.revision,
      appendLinkedSession: link
    })
    expect(deduped.linkedSessions).toHaveLength(1)
  } finally {
    store.close()
  }
})
