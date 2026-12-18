import type { BotGroupStore } from './bot-group-store'
import type { BotGroupMember } from '../../shared/bots/bot-group'

function deleteRoomMessages(store: BotGroupStore, groupId: string, threadId?: string): void {
  const ofRoom = `SELECT id FROM bot_group_messages WHERE group_id = ?${threadId === undefined ? '' : " AND json_extract(record, '$.threadId') = ?"}`
  const parameters = threadId === undefined ? [groupId] : [groupId, threadId]
  const operations = `SELECT operation_id FROM bot_group_operations WHERE message_id IN (${ofRoom})`
  for (const statement of [
    `DELETE FROM bot_group_worker_operations WHERE operation_id IN (${operations})`,
    `DELETE FROM bot_group_pending WHERE operation_id IN (${operations})`,
    `DELETE FROM bot_group_operations WHERE message_id IN (${ofRoom})`,
    `DELETE FROM bot_group_remote_asks WHERE message_id IN (${ofRoom})`,
    `DELETE FROM bot_group_messages WHERE id IN (${ofRoom})`
  ]) {
    store.db.prepare(statement).run(...parameters)
  }
}

export function deleteBotGroupRecords(store: BotGroupStore, groupId: string): void {
  store.transaction(() => {
    deleteRoomMessages(store, groupId)
    for (const table of [
      'bot_group_pending',
      'bot_group_sidebar',
      'bot_group_consensus',
      'bot_group_direct_operations'
    ]) {
      store.db.prepare(`DELETE FROM ${table} WHERE group_id = ?`).run(groupId)
    }
    store.db.prepare('DELETE FROM bot_groups WHERE id = ?').run(groupId)
  })
}

export function deleteBotGroupThreadRecords(
  store: BotGroupStore,
  groupId: string,
  threadId: string
): BotGroupMember[] {
  const group = store.get(groupId)
  const thread = group.threads?.find((entry) => entry.id === threadId)
  if (!thread) {
    throw new Error('Group thread not found.')
  }
  store.transaction(() => {
    store.db
      .prepare(`UPDATE bot_group_sidebar SET latest = NULL WHERE group_id = ? AND
      json_extract(latest, '$.sequence') IN (SELECT sequence FROM bot_group_messages
      WHERE group_id = ? AND json_extract(record, '$.threadId') = ?)`)
      .run(groupId, groupId, threadId)
    deleteRoomMessages(store, groupId, threadId)
    store.db
      .prepare('DELETE FROM bot_group_direct_operations WHERE group_id = ? AND thread_id = ?')
      .run(groupId, threadId)
    const excluded = { ...group.topicExcludedMembers }
    delete excluded[threadId]
    store.put({
      ...group,
      revision: group.revision + 1,
      threads: group.threads?.filter((entry) => entry.id !== threadId),
      topicExcludedMembers: excluded
    })
  })
  return thread.members
}
