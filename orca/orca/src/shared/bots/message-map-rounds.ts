import {
  mergeMessageMapTransfers,
  messageMapActorKey,
  type MessageMapTransfer
} from './bot-group-message-map'

export type MessageMapTreeRow = {
  transfer: MessageMapTransfer
  depth: number
  guides: boolean[]
  last: boolean
}
export type MessageMapRound = {
  id: string
  question: MessageMapTransfer | undefined
  rows: MessageMapTreeRow[]
}

/** Parent links only come from recorded transfers; time adjacency never implies a handoff. */
export function messageMapRounds(transfers: readonly MessageMapTransfer[]): MessageMapRound[] {
  const ordered = mergeMessageMapTransfers([], transfers)
  const grouped = new Map<string, MessageMapTransfer[]>()
  for (const transfer of ordered) {
    const root = transfer.rootId ?? (transfer.from.kind === 'owner' ? transfer.id : 'earlier')
    grouped.set(root, [...(grouped.get(root) ?? []), transfer])
  }
  return [...grouped]
    .map(([id, group]) => {
      const byId = new Map(group.map((transfer) => [transfer.id, transfer]))
      const children = new Map<string | undefined, MessageMapTransfer[]>()
      const attached = new Set<string>()
      for (const transfer of group) {
        const known = (transfer.after ?? []).flatMap((key) => byId.get(key) ?? [])
        const ownerRoot = group.find(
          (candidate) =>
            candidate.id !== transfer.id &&
            candidate.kind === 'message' &&
            candidate.from.kind === 'owner' &&
            attached.has(candidate.id)
        )
        // A combined summary after multiple parallel worker returns hangs cleanly under the round root instead of one arbitrary branch.
        const multiWorkerSummary =
          known.length > 1 &&
          transfer.to.kind === 'owner' &&
          known.every((candidate) => candidate.from.kind === 'worker')
        const parent = multiWorkerSummary
          ? ownerRoot
          : (known.find(
              (candidate) => messageMapActorKey(candidate.to) === messageMapActorKey(transfer.from)
            ) ?? (known.length === 1 ? known[0] : undefined))
        const parentId = parent && attached.has(parent.id) ? parent.id : undefined
        children.set(parentId, [...(children.get(parentId) ?? []), transfer])
        attached.add(transfer.id)
      }
      const rows: MessageMapTreeRow[] = []
      const stack = [...(children.get(undefined) ?? [])].toReversed().map((transfer, index) => ({
        transfer,
        depth: 0,
        guides: [] as boolean[],
        last: index === 0
      }))
      while (stack.length) {
        const row = stack.pop()!
        rows.push(row)
        const next = children.get(row.transfer.id) ?? []
        for (let index = next.length - 1; index >= 0; index--) {
          stack.push({
            transfer: next[index],
            depth: row.depth + 1,
            guides: [...row.guides, !row.last],
            last: index === next.length - 1
          })
        }
      }
      return {
        id,
        question: group.find(
          (transfer) => transfer.kind === 'message' && transfer.from.kind === 'owner'
        ),
        rows
      }
    })
    .sort(
      (left, right) =>
        (left.question?.order ?? left.rows[0]?.transfer.order ?? 0) -
        (right.question?.order ?? right.rows[0]?.transfer.order ?? 0)
    )
}
