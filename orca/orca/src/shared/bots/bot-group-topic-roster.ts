import type { BotGroup, BotGroupMember } from './bot-group-schema'
import { remoteMemberKey } from './bot-group-mentions'

/** The group as one room sees it: that room's member sessions in `members`. */
export function botGroupRoom(group: BotGroup, threadId: string | undefined): BotGroup {
  const thread = threadId ? group.threads?.find((thread) => thread.id === threadId) : undefined
  if (threadId && !thread) {
    throw new Error('This thread is no longer in the group.')
  }
  const replyMode = group.replyMode
  const excluded = new Set(group.topicExcludedMembers?.[threadId ?? 'main'] ?? [])
  const members = (thread?.members ?? group.members).filter((member) => !excluded.has(member.botId))
  return {
    ...group,
    members,
    remoteMembers: group.remoteMembers?.filter((member) => !excluded.has(remoteMemberKey(member))),
    replyMode:
      replyMode.kind === 'bot' && !members.some((member) => member.botId === replyMode.botId)
        ? { kind: 'mentions' }
        : replyMode
  }
}

/** Every room's members: the original room's, then each thread's. */
export function botGroupRoomMembers(
  group: Pick<BotGroup, 'members' | 'threads' | 'topicExcludedMembers'>
): BotGroupMember[][] {
  return [
    group.members.filter((member) => !group.topicExcludedMembers?.main?.includes(member.botId)),
    ...(group.threads ?? []).map((thread) =>
      thread.members.filter(
        (member) => !group.topicExcludedMembers?.[thread.id]?.includes(member.botId)
      )
    )
  ]
}

export function botGroupActiveMemberOf(
  groups: readonly BotGroup[],
  sessionId: string
): { group: BotGroup; member: BotGroupMember; threadId: string | undefined } | null {
  for (const group of groups) {
    for (const threadId of [undefined, ...(group.threads ?? []).map((thread) => thread.id)]) {
      const room = botGroupRoom(group, threadId)
      const member = room.members.find((member) => member.sessionId === sessionId)
      if (member) {
        return { group: room, member, threadId }
      }
    }
  }
  return null
}
