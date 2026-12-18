import {
  resolveMatterSourceMode,
  type MatterCollectionConfig
} from '../../shared/work-items/matter-collection-types'
import type { MatterCollectionStore } from './matter-collection-store'
import type { MatterCollectionAgent } from './matter-collection-agent'
import { MatterGenerationTimeoutError } from './matter-collection-errors'
import {
  filterMatterContextNoise,
  filterMisattributedFeatureExtractions,
  partitionMatterBatchByNoise
} from './matter-collection-noise-filter'

export function hasReadyMatterMessages(
  database: MatterCollectionStore,
  config: MatterCollectionConfig
): boolean {
  return (
    database.pending(
      config.profile,
      1,
      config.sources
        .filter((source) => source.kind !== 'todo' && (source.scheduled || source.realtime))
        .map((source) => source.id)
    ).length > 0
  )
}

export async function processPendingMatters(
  database: MatterCollectionStore,
  agent: Pick<MatterCollectionAgent, 'extract'>,
  config: MatterCollectionConfig,
  signal: AbortSignal,
  onStage: (stage: string) => void
): Promise<void> {
  const selected = new Set(
    config.sources
      .filter((source) => source.kind !== 'todo' && (source.scheduled || source.realtime))
      .map((source) => source.id)
  )
  database.prepareConversationAnalysis(config.profile, [...selected])
  const batchSizes = new Map<string, number>()
  for (;;) {
    signal.throwIfAborted()
    const first = database.pending(config.profile, 1, [...selected])[0]
    const batch = first
      ? database.pending(config.profile, batchSizes.get(first.conversationId) ?? 50, [
          first.conversationId
        ])
      : []
    if (!batch.length) {
      break
    }
    let size = 0
    const bounded = [] as typeof batch
    for (const message of batch) {
      if (bounded.length && size + message.excerpt.length > 60000) {
        break
      }
      bounded.push(message)
      size += message.excerpt.length
    }
    const conversationId = bounded[0].conversationId
    const pendingItems = database
      .items(config.profile)
      .filter((item) => item.status === 'pending' && !item.deletedAt && !item.todo)
      .slice(0, 200)
    const previous = database.context(
      config.profile,
      conversationId,
      bounded[0].sentAt,
      20,
      bounded.map((message) => message.key)
    )
    const earlierSources = pendingItems.flatMap((item) =>
      item.sources
        .filter((source) => source.conversationId === conversationId)
        .map(
          (source) =>
            database.message(config.profile, conversationId, source.messageId) ?? {
              ...source,
              profile: config.profile,
              kind: bounded[0].kind
            }
        )
    )
    const evidence = database.expandEvidence([...bounded, ...previous, ...earlierSources])
    const currentKeys = new Set(bounded.map((message) => message.key))
    const rawContext = evidence.filter((message) => !currentKeys.has(message.key))
    const { kept, ignored } = partitionMatterBatchByNoise(bounded, rawContext, config)
    if (ignored.length > 0) {
      database.commitExtraction(config.profile, ignored, [], evidence)
    }
    if (kept.length === 0) {
      onStage(`已自动忽略「${bounded[0].conversationName}」的 ${ignored.length} 条群聊噪声消息`)
      continue
    }
    const earlierKeys = new Set(earlierSources.map((source) => source.key))
    const context = filterMatterContextNoise(rawContext, earlierKeys, config)
    onStage(
      `整理「${kept[0].conversationName}」的 ${kept.length} 条消息，剩余 ${database.pendingCount(config.profile)} 条`
    )
    const sourceConfig = config.sources.find((source) => source.id === conversationId)
    const collectionMode = resolveMatterSourceMode(sourceConfig ?? { kind: kept[0].kind })
    try {
      const rawDecisions = await agent.extract(
        config.identity,
        kept,
        context,
        pendingItems,
        signal,
        collectionMode,
        config.profile
      )
      signal.throwIfAborted()
      const decisions = filterMisattributedFeatureExtractions(rawDecisions, evidence, config)
      database.commitExtraction(config.profile, kept, decisions, evidence)
      batchSizes.set(conversationId, Math.min(50, kept.length * 2))
      onStage('已保存识别结果')
    } catch (error) {
      signal.throwIfAborted()
      if (!(error instanceof MatterGenerationTimeoutError)) {
        throw error
      }
      if (kept.length > 1) {
        const batchSize = Math.max(1, Math.floor(kept.length / 2))
        batchSizes.set(conversationId, batchSize)
        onStage(`本批超时，改用 ${batchSize} 条消息继续整理`)
      } else {
        database.deferMessage(kept[0], error.message)
        onStage('已暂缓一条超时消息，继续整理其他消息；稍后自动重试')
      }
    }
  }
}
