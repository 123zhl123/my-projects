import type {
  CollectedMatter,
  MatterCollectionConfig,
  MatterEditProposal
} from '../../shared/work-items/matter-collection-types'
import type { MatterCollectionAgent } from './matter-collection-agent'
import type { MatterCollectionStore } from './matter-collection-store'
import { matterEditSchema, matterReorganizeSchema } from './matter-collection-validation'

export async function reorganizeCollectedMatter(
  database: MatterCollectionStore,
  agent: MatterCollectionAgent,
  getConfig: () => MatterCollectionConfig,
  input: unknown,
  signal: AbortSignal
): Promise<CollectedMatter> {
  const request = matterReorganizeSchema.parse(input)
  const { profile, identity } = getConfig()
  const item = database.item(profile, request.id)
  if (item.revision !== request.revision || item.deletedAt) {
    throw new Error('事项已更新或已删除，请刷新后再重新整理')
  }
  if (!item.sources.length) {
    throw new Error('该事项缺少原始消息来源，无法重新整理')
  }
  const reorganized = await agent.reorganize(identity, item, signal, profile)
  if (
    getConfig().profile !== profile ||
    database.item(profile, request.id).revision !== request.revision
  ) {
    throw new Error('事项在重新整理期间已更新，请刷新后重试')
  }
  return database.update(profile, {
    id: request.id,
    revision: request.revision,
    title: reorganized.title,
    content: reorganized.content,
    ...(reorganized.category ? { category: reorganized.category } : {}),
    ...(reorganized.people ? { people: reorganized.people } : {})
  })
}

export async function suggestCollectedMatterEdit(
  database: MatterCollectionStore,
  agent: MatterCollectionAgent,
  getConfig: () => MatterCollectionConfig,
  input: unknown,
  signal: AbortSignal
): Promise<MatterEditProposal> {
  const request = matterEditSchema.parse(input)
  const { profile, identity } = getConfig()
  const item = database.item(profile, request.id)
  if (item.revision !== request.revision || item.deletedAt) {
    throw new Error('事项已更新或已删除，请刷新后再修改')
  }
  const proposal = await agent.suggest(item, request.instruction, request.history, signal, {
    profile,
    identity
  })
  if (
    getConfig().profile !== profile ||
    database.item(profile, request.id).revision !== request.revision
  ) {
    throw new Error('事项已更新，请基于最新内容重新生成修改建议')
  }
  return { ...proposal, revision: item.revision }
}
