import type { BotGroup, BotGroupMessage, BotGroupTurn } from './bot-group'

export type MessageMapActor =
  | { kind: 'owner'; id: 'owner'; name: string }
  | ({ kind: 'bot'; environmentId?: string } & Pick<
      BotGroupTurn,
      'botId' | 'botName' | 'avatar' | 'avatarColor' | 'avatarOutfit'
    >)
  | {
      kind: 'worker'
      workerId: string
      dispatchId: string
      workerName: string
      agent?: string | null
    }

export type MessageMapTransferStatus = 'running' | 'completed' | 'failed' | 'stopped' | 'waiting'

export type MessageMapTransfer = {
  id: string
  from: MessageMapActor
  to: MessageMapActor
  text: string
  at: number | null
  order: number
  sequence?: number
  rootId?: string
  /** Known earlier transfers, including when a historical timestamp is absent. */
  after?: string[]
  kind:
    | 'message'
    | 'request'
    | 'reply'
    | 'handoff'
    | 'dispatch'
    | 'report'
    | 'question'
    | 'escalation'
    | 'status'
  truncated?: boolean
  unavailable?: boolean
  /** Worker dispatch linked to this transfer, used to jump to the worker tab. */
  dispatchId?: string
  /** Live worker status when representing an active dispatch or completion. */
  status?: MessageMapTransferStatus
  /** Concise Chinese semantic badge (e.g. 派发任务 / 追加指令 / 汇报完成 / 结果汇报). */
  badge?: string
  /** Optional subject line for orchestration messages. */
  subject?: string
}

export type BotGroupMessageMapPage = {
  group: BotGroup
  transfers: MessageMapTransfer[]
  beforeSequence: number | null
  hasEarlier: boolean
}

export function messageMapActorKey(actor: MessageMapActor): string {
  if (actor.kind === 'owner') {
    return 'owner'
  }
  if (actor.kind === 'worker') {
    return `worker:${actor.workerId}`
  }
  return `${actor.environmentId ?? ''}:${actor.botId}`
}

export function messageMapActorName(actor: MessageMapActor): string {
  if (actor.kind === 'owner') {
    return actor.name
  }
  if (actor.kind === 'worker') {
    return actor.workerName
  }
  return actor.botName
}

export function mergeMessageMapTransfers(
  current: readonly MessageMapTransfer[],
  incoming: readonly MessageMapTransfer[]
): MessageMapTransfer[] {
  const byId = new Map(current.map((transfer) => [transfer.id, transfer]))
  for (const transfer of incoming) {
    byId.set(transfer.id, transfer)
  }
  const compare = (left: MessageMapTransfer, right: MessageMapTransfer) =>
    left.order - right.order ||
    (left.sequence ?? 0) - (right.sequence ?? 0) ||
    left.id.localeCompare(right.id)
  const pending = new Map<string, number>()
  const following = new Map<string, string[]>()
  const ready: MessageMapTransfer[] = []
  for (const transfer of byId.values()) {
    const dependencies = [...new Set(transfer.after)].filter(
      (id) => id !== transfer.id && byId.has(id)
    )
    pending.set(transfer.id, dependencies.length)
    if (dependencies.length === 0) {
      ready.push(transfer)
    }
    for (const id of dependencies) {
      following.set(id, [...(following.get(id) ?? []), transfer.id])
    }
  }
  const ordered: MessageMapTransfer[] = []
  while (ready.length) {
    ready.sort(compare)
    const transfer = ready.shift()!
    ordered.push(transfer)
    for (const id of following.get(transfer.id) ?? []) {
      const remaining = pending.get(id)! - 1
      pending.set(id, remaining)
      if (remaining === 0) {
        ready.push(byId.get(id)!)
      }
    }
  }
  const emitted = new Set(ordered.map((transfer) => transfer.id))
  return [
    ...ordered,
    ...[...byId.values()].filter((transfer) => !emitted.has(transfer.id)).sort(compare)
  ]
}

export const messageMapRootIds = (messages: readonly BotGroupMessage[]) => [
  ...new Set(messages.map((message) => message.rootRequestId ?? message.id))
]
