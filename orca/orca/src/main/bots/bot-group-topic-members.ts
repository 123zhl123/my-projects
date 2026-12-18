import { retireMembers } from './bot-group-retirement'
import type { z } from 'zod'
import {
  botGroupRemoteKey,
  botGroupRoom,
  type BotGroupTopicMemberUpdate
} from '../../shared/bots/bot-group'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import type { BotGroupRuntime } from './bot-group-runtime'
import { closeSessions, requireGroupBots, startMembers } from './bot-group-membership'

export function updateBotGroupTopicMember(
  groups: BotGroupRuntime,
  input: z.infer<typeof BotGroupTopicMemberUpdate>
) {
  return runKeyedSerializedOperation(groups.queues, input.groupId, async () => {
    const previous = groups.store.get(input.groupId)
    if (previous.revision !== input.revision) {
      throw new Error('群聊成员已变化，请刷新后重试。')
    }
    botGroupRoom(previous, input.threadId)
    const roomKey = input.threadId ?? 'main'
    const excluded = new Set(previous.topicExcludedMembers?.[roomKey] ?? [])
    const local = previous.members.find((member) => member.botId === input.memberId)
    const remote = previous.remoteMembers?.find(
      (member) => botGroupRemoteKey(member) === input.memberId
    )
    if (!local && !remote) {
      throw new Error('此 Bot 不在群组默认成员中。')
    }
    if (input.present === !excluded.has(input.memberId)) {
      return previous
    }
    const fresh =
      input.present && local
        ? await startMembers(groups, requireGroupBots(groups, [local.botId]))
        : []
    if (input.present) {
      excluded.delete(input.memberId)
    } else {
      excluded.add(input.memberId)
    }
    const members = (room: typeof previous.members) =>
      fresh.length
        ? room.map((member) => (member.botId === input.memberId ? fresh[0] : member))
        : room
    try {
      return await retireMembers(groups, {
        ...previous,
        ...(input.threadId
          ? {
              threads: previous.threads?.map((thread) =>
                thread.id === input.threadId
                  ? { ...thread, members: members(thread.members) }
                  : thread
              )
            }
          : { members: members(previous.members) }),
        topicExcludedMembers: { ...previous.topicExcludedMembers, [roomKey]: [...excluded] }
      })
    } catch (error) {
      await closeSessions(groups, fresh)
      throw error
    }
  })
}
