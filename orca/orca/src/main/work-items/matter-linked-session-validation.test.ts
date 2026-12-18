import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { MatterCollectionStore } from './matter-collection-store'
import { matterUpdateSchema } from './matter-collection-validation'

it('keeps the Agent and workspace identity after validating and reopening a linked email', () => {
  const directory = mkdtempSync(join(tmpdir(), 'matter-agent-link-'))
  const file = join(directory, 'mail.sqlite')
  let store = new MatterCollectionStore(file)
  try {
    const message = {
      key: 'source',
      profile: 'corp:000123',
      kind: 'direct' as const,
      conversationId: 'conversation',
      conversationName: '开发',
      messageId: 'message',
      senderName: '同事',
      sentAt: 1796010000000,
      excerpt: '确认后发布'
    }
    store.ingest([message])
    store.commitExtraction(
      message.profile,
      [message],
      [{ content: '确认后发布', sourceKeys: ['source'] }]
    )
    const [item] = store.items(message.profile)
    const link = {
      id: 'link-agent',
      targetKind: 'agent' as const,
      hostId: 'local',
      targetId: 'cfuse',
      targetName: 'CFuse',
      agent: 'cfuse' as const,
      workspaceId: 'folder:agent-chat:cfuse:workspace',
      sessionId: 'cfuse-session',
      sessionTitle: '发布确认',
      model: 'Sonnet',
      reasoningEffort: 'High',
      createdAt: 1796016000000
    }
    const update = matterUpdateSchema.parse({
      id: item.id,
      revision: item.revision,
      appendLinkedSession: link
    })
    store.update(message.profile, update)
    store.close()
    store = new MatterCollectionStore(file)
    expect(store.items(message.profile)[0].linkedSessions).toEqual([link])
    for (const required of ['workspaceId', 'agent']) {
      const incomplete: Record<string, unknown> = { ...link }
      delete incomplete[required]
      expect(
        matterUpdateSchema.safeParse({ ...update, appendLinkedSession: incomplete }).success
      ).toBe(false)
    }
    expect(
      matterUpdateSchema.safeParse({
        ...update,
        appendLinkedSession: { ...link, targetKind: 'bot' }
      }).success
    ).toBe(true)
  } finally {
    store.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
