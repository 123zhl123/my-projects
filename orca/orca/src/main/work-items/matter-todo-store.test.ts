import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { MatterCollectionStore } from './matter-collection-store'
import { parseMatterTodo } from './matter-todo-dws'

it('keeps one email per account and task across updates, local edits, archive, deletion and restart', () => {
  const directory = mkdtempSync(join(tmpdir(), 'matter-todo-store-'))
  const file = join(directory, 'mail.sqlite')
  let store = new MatterCollectionStore(file)
  const profile = 'corp:000123'
  const raw = {
    taskId: 'todo-a',
    subject: '相同标题',
    description: '核对生产配置',
    isDone: false,
    dueTime: 1796400000000,
    modifiedTime: 1796300000000
  }
  try {
    const first = parseMatterTodo(raw)
    store.syncTodo(profile, first)
    store.syncTodo(profile, parseMatterTodo(Object.fromEntries(Object.entries(raw).toReversed())))
    store.syncTodo(profile, parseMatterTodo({ ...raw, taskId: 'todo-b' }))
    store.syncTodo('corp:000456', first)
    store.syncTodo(profile, parseMatterTodo({ ...raw, taskId: 'old-completed', isDone: true }))
    expect(store.items(profile)).toHaveLength(2)
    expect(store.items('corp:000456')).toHaveLength(1)
    expect(store.pendingCount(profile)).toBe(0)
    const a = store.items(profile).find((item) => item.todo?.taskId === 'todo-a')!
    const b = store.items(profile).find((item) => item.todo?.taskId === 'todo-b')!
    expect(a.revision).toBe(1)
    expect(a.category).toBe('followup')
    expect(a.sources[0].sourceKind).toBe('todo')
    expect(a.sources[0].messageId).toBe('todo-a')
    store.syncTodo(
      profile,
      parseMatterTodo({ ...raw, description: '修正后的生产配置', dueTime: 1796500000000 })
    )
    const updated = store.item(profile, a.id)
    expect(updated.content).toContain('修正后的生产配置')
    expect(updated.todo?.dueAt).toBe(1796500000000)
    const edited = store.update(profile, {
      id: a.id,
      revision: updated.revision,
      title: '我的标题',
      content: '我补充的执行计划',
      status: 'confirmed',
      category: 'memo'
    })
    store.syncTodo(
      profile,
      parseMatterTodo({ ...raw, subject: '新远端标题', isDone: true, modifiedTime: 1796510000000 })
    )
    const archived = store.item(profile, a.id)
    expect(archived).toMatchObject({
      id: a.id,
      title: '我的标题',
      content: '我补充的执行计划',
      status: 'confirmed',
      category: 'memo',
      todo: { isDone: true, subject: '新远端标题' }
    })
    expect(archived.revision).toBe(edited.revision + 1)
    store.update(profile, { id: b.id, revision: b.revision, deleted: true })
    store.syncTodo(profile, parseMatterTodo({ ...raw, taskId: 'todo-b', subject: '不要重新生成' }))
    expect(store.item(profile, b.id).deletedAt).toBeTruthy()
    const message = {
      profile,
      kind: 'group' as const,
      key: 'chat-message',
      conversationId: 'chat',
      conversationName: '群聊',
      messageId: 'chat-1',
      senderName: '同事',
      sentAt: 1796510000000,
      excerpt: '讨论同一主题'
    }
    store.ingest([message])
    expect(() =>
      store.commitExtraction(
        profile,
        [message],
        [
          {
            existingId: a.id,
            expectedRevision: archived.revision,
            content: '错误合并',
            sourceKeys: [message.key]
          }
        ]
      )
    ).toThrow('待办邮件')
    store.commitExtraction(
      profile,
      [message],
      [{ content: archived.content, sourceKeys: [message.key] }]
    )
    expect(store.items(profile)).toHaveLength(3)
    store.close()
    store = new MatterCollectionStore(file)
    expect(store.item(profile, a.id)).toMatchObject({
      todo: { taskId: 'todo-a', isDone: true },
      status: 'confirmed'
    })
    expect(store.item(profile, b.id).deletedAt).toBeTruthy()
  } finally {
    store.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
