import { randomUUID } from 'node:crypto'
import type {
  CollectedMatter,
  MatterCategory,
  MatterEvidence,
  MatterLinkedSession
} from '../../shared/work-items/matter-collection-types'
import type { CollectedMessage, MatterExtraction } from './matter-collection-store'

export type MatterUpdateInput = {
  id: string
  revision: number
  title?: string
  content?: string
  category?: MatterCategory
  people?: string[]
  status?: 'pending' | 'confirmed'
  deleted?: boolean
  appendLinkedSession?: MatterLinkedSession
}

export function applyMatterUpdate(
  existing: CollectedMatter,
  input: MatterUpdateInput,
  now = Date.now()
): CollectedMatter {
  const linkOnly =
    Boolean(input.appendLinkedSession) &&
    input.title === undefined &&
    input.content === undefined &&
    input.category === undefined &&
    input.people === undefined &&
    input.status === undefined &&
    input.deleted === undefined
  if (!linkOnly && existing.revision !== input.revision) {
    throw new Error('事项已更新，请刷新后再保存')
  }
  const item = structuredClone(existing)
  if (input.title !== undefined) {
    item.title = input.title
  }
  if (input.content !== undefined) {
    item.content = input.content
  }
  if (input.category !== undefined) {
    item.category = input.category
  }
  if (input.people !== undefined) {
    item.people = input.people
  }
  if (input.status !== undefined) {
    item.status = input.status
  }
  if (input.deleted !== undefined) {
    item.deletedAt = input.deleted ? now : undefined
  }
  if (input.appendLinkedSession) {
    const links = item.linkedSessions ?? []
    if (!links.some((entry) => entry.id === input.appendLinkedSession!.id)) {
      item.linkedSessions = [...links, input.appendLinkedSession]
    }
  }
  item.updatedAt = now
  item.revision++
  return item
}

function sourcesUnion(...groups: MatterEvidence[][]): MatterEvidence[] {
  return [...new Map(groups.flat().map((source) => [source.key, source])).values()].sort(
    (a, b) => a.sentAt - b.sentAt || a.key.localeCompare(b.key)
  )
}

export function completeStoredMatterSources(
  item: CollectedMatter,
  messages: CollectedMessage[],
  now = Date.now()
): CollectedMatter | undefined {
  const sources = sourcesUnion(
    item.sources,
    messages.map(({ profile: _profile, kind: _kind, ...source }) => source)
  )
  return sources.length > item.sources.length
    ? { ...item, sources, revision: item.revision + 1, updatedAt: now }
    : undefined
}

export function applyMatterExtractions(
  items: CollectedMatter[],
  batch: CollectedMessage[],
  decisions: MatterExtraction[],
  evidence: CollectedMessage[],
  now = Date.now()
): CollectedMatter[] {
  const working = [...items]
  const messages = new Map(
    evidence
      .filter((message) => message.profile === batch[0]?.profile)
      .map((message) => [message.key, message])
  )
  const batchKeys = new Set(batch.map((message) => message.key))
  const changed = new Map<string, CollectedMatter>()
  const touched = new Set<string>()
  const confirmed = new Set(
    items
      .filter((item) => item.status === 'confirmed')
      .flatMap((item) => item.sources.map((source) => source.key))
  )
  for (const decision of decisions) {
    if (!decision.sourceKeys.length || decision.sourceKeys.some((key) => !messages.has(key))) {
      throw new Error('识别结果引用了上下文之外的消息')
    }
    const currentKeys = decision.sourceKeys.filter((key) => batchKeys.has(key))
    if (!currentKeys.length) {
      throw new Error('事项没有引用本批新增消息')
    }
    const additions = decision.sourceKeys
      .map((key) => messages.get(key)!)
      .map(({ profile: _profile, kind: _kind, ...source }) => source)
    const existing = decision.existingId
      ? working.find((item) => item.id === decision.existingId)
      : working.find(
          (item) =>
            !item.deletedAt &&
            item.status === 'pending' &&
            item.content === decision.content &&
            !item.todo
        )
    if (decision.existingId && !existing) {
      throw new Error('识别结果引用了不存在的事项')
    }
    if (existing?.todo) {
      throw new Error('聊天识别不能更新或合并待办邮件')
    }
    if (existing?.deletedAt) {
      continue
    }
    if (
      existing &&
      (existing.status !== 'pending' ||
        (decision.existingId && decision.expectedRevision !== existing.revision))
    ) {
      throw new Error('事项已更新或已确认，保留消息后重新整理')
    }
    const mergeItems = (decision.mergeIds ?? []).map((id) => working.find((item) => item.id === id))
    for (const item of mergeItems) {
      if (
        !item ||
        item.todo ||
        item.id === existing?.id ||
        item.deletedAt ||
        item.status !== 'pending' ||
        item.revision !== decision.mergeRevisions?.[item.id]
      ) {
        throw new Error('待合并事项已变化，原消息已保留')
      }
    }
    const ids = [...(existing ? [existing.id] : []), ...mergeItems.map((item) => item!.id)]
    if ((decision.existingId || decision.mergeIds?.length) && ids.some((id) => touched.has(id))) {
      throw new Error('同一事项在本批被重复更新或合并')
    }
    ids.forEach((id) => touched.add(id))
    if (!existing && currentKeys.every((key) => confirmed.has(key))) {
      continue
    }
    if (
      !existing &&
      items.some(
        (item) =>
          item.deletedAt &&
          !item.mergedInto &&
          item.sources.some((source) => currentKeys.includes(source.key))
      )
    ) {
      continue
    }
    const item: CollectedMatter = existing
      ? structuredClone(existing)
      : {
          id: randomUUID(),
          ...(decision.title ? { title: decision.title } : {}),
          content: decision.content,
          ...(decision.category ? { category: decision.category } : {}),
          ...(decision.people?.length ? { people: decision.people } : {}),
          status: 'pending',
          sources: [],
          revision: 0,
          createdAt: now,
          updatedAt: now
        }
    const sources = sourcesUnion(
      item.sources,
      additions,
      ...mergeItems.map((merged) => merged!.sources)
    )
    const nextTitle = decision.title ?? item.title
    const nextCategory = decision.category ?? item.category
    const nextPeople = decision.people ?? item.people
    const peopleChanged = JSON.stringify(item.people ?? []) !== JSON.stringify(nextPeople ?? [])
    if (
      !existing ||
      item.title !== nextTitle ||
      item.category !== nextCategory ||
      item.content !== decision.content ||
      peopleChanged ||
      sources.length !== item.sources.length ||
      mergeItems.length
    ) {
      if (nextTitle !== undefined) {
        item.title = nextTitle
      }
      if (nextCategory !== undefined) {
        item.category = nextCategory
      }
      if (nextPeople !== undefined) {
        item.people = nextPeople
      }
      item.content = decision.content
      item.sources = sources
      item.revision++
      item.updatedAt = now
      changed.set(item.id, item)
      const position = working.findIndex((row) => row.id === item.id)
      if (position === -1) {
        working.push(item)
      } else {
        working[position] = item
      }
    }
    for (const merged of mergeItems) {
      changed.set(merged!.id, {
        ...merged!,
        deletedAt: now,
        mergedInto: item.id,
        updatedAt: now,
        revision: merged!.revision + 1
      })
    }
  }
  return [...changed.values()]
}
