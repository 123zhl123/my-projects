import {
  botGroupRoom,
  botGroupRoomMembers,
  botGroupRemoteKey,
  indexBotGroupJournal,
  type BotGroup,
  type BotGroupMember
} from '../../shared/bots/bot-group'
import type { BotGroupRuntime } from './bot-group-runtime'
import { requireStructuredHost } from './bot-chat-session'
import { closeMemberChat } from './bot-mail-chat'

/** Saves `next` as the following revision; members it dropped keep their turns frozen as
 *  they stood, and their sessions close. A default that left falls back to mentions only. */
export async function retireMembers(groups: BotGroupRuntime, next: BotGroup): Promise<BotGroup> {
  const previous = groups.store.get(next.id)
  const allowed = new Set([
    ...next.members.map((member) => member.botId),
    ...(next.remoteMembers ?? []).map(botGroupRemoteKey)
  ])
  next = {
    ...next,
    topicExcludedMembers: Object.fromEntries(
      Object.entries(next.topicExcludedMembers ?? {}).map(([room, ids]) => [
        room,
        ids.filter((id) => allowed.has(id))
      ])
    )
  }
  const { replyMode } = next
  const group: BotGroup = {
    ...withFormerSessions(previous, next),
    revision: previous.revision + 1,
    replyMode:
      replyMode.kind === 'bot' && !next.members.some((member) => member.botId === replyMode.botId)
        ? { kind: 'mentions' }
        : replyMode
  }
  const kept = new Set(
    botGroupRoomMembers(group)
      .flat()
      .map((member) => member.sessionId)
  )
  const leaving = botGroupRoomMembers(previous)
    .flat()
    .filter((old) => !kept.has(old.sessionId))
  const remoteLeaving = new Map(
    [undefined, ...(previous.threads ?? []).map((thread) => thread.id)].map((threadId) => {
      const before = botGroupRoom(previous, threadId)
      const after = botGroupRoom(group, threadId)
      const kept = new Set((after.remoteMembers ?? []).map(botGroupRemoteKey))
      return [
        threadId,
        new Set((before.remoteMembers ?? []).map(botGroupRemoteKey).filter((key) => !kept.has(key)))
      ]
    })
  )
  if (leaving.length === 0 && [...remoteLeaving.values()].every((keys) => keys.size === 0)) {
    groups.store.put(group)
    groups.changed()
    return group
  }
  const host = leaving.length > 0 ? await requireStructuredHost(groups.runtime) : null
  const frozen = new Map<string, ReturnType<typeof indexBotGroupJournal>>()
  const messages = groups.store.messages(group.id, Number.MAX_SAFE_INTEGER)
  for (const { sessionId } of leaving) {
    // Only the turns the member ran in this room, and the rows that place them.
    const operationIds = messages.flatMap((message) =>
      message.turns.flatMap((turn) => (turn.sessionId === sessionId ? [turn.operationId] : []))
    )
    const { snapshot } = await (
      await host!.journalReads(sessionId)
    ).operationWindow({ operationIds })
    frozen.set(sessionId, indexBotGroupJournal(snapshot))
  }
  groups.store.transaction(() => {
    groups.store.put(group)
    for (const message of groups.store.messages(group.id, Number.MAX_SAFE_INTEGER)) {
      const retired = message.turns.filter((turn) => frozen.has(turn.sessionId))
      const stoppedRemote = remoteLeaving.get(message.threadId)
      const stopAsk = (ask: NonNullable<typeof message.remoteAsks>[number]) =>
        !ask.reply && stoppedRemote?.has(botGroupRemoteKey(ask))
      if (retired.length === 0 && !message.remoteAsks?.some(stopAsk)) {
        continue
      }
      // A retired turn is owed nothing more, so its pending send goes with it.
      groups.store.delivered(retired.map((turn) => turn.operationId))
      groups.store.update({
        ...message,
        remoteAsks: message.remoteAsks?.map((ask) =>
          stopAsk(ask) ? { ...ask, stopped: true } : ask
        ),
        turns: message.turns.map((turn) => {
          const read = frozen.get(turn.sessionId)
          return read
            ? {
                ...turn,
                revoked: true,
                frozenItems: read(turn.operationId, turn.workerDispatchIds)
              }
            : turn
        })
      })
    }
  })
  await Promise.allSettled(leaving.map((member) => closeMemberChat(groups.runtime, member)))
  groups.changed()
  return group
}

/** Each room remembers the sessions that left it, so its Session History rows still open it. */
function withFormerSessions(previous: BotGroup, next: BotGroup): BotGroup {
  type Room = Pick<BotGroup, 'members' | 'formerSessionIds'>
  const remember = <T extends Room>(
    room: T,
    before: Room | undefined,
    members: readonly BotGroupMember[]
  ): T => {
    const left = (before?.members ?? [])
      .map((member) => member.sessionId)
      .filter((sessionId) => !members.some((member) => member.sessionId === sessionId))
    return left.length === 0
      ? room
      : { ...room, formerSessionIds: [...(room.formerSessionIds ?? []), ...left] }
  }
  return {
    ...remember(next, botGroupRoom(previous, undefined), botGroupRoom(next, undefined).members),
    ...(next.threads && {
      threads: next.threads.map((thread) =>
        remember(
          thread,
          previous.threads?.some((entry) => entry.id === thread.id)
            ? botGroupRoom(previous, thread.id)
            : undefined,
          botGroupRoom(next, thread.id).members
        )
      )
    })
  }
}
