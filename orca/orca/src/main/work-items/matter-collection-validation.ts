import {
  MATTER_CATEGORIES,
  type CollectedMatter
} from '../../shared/work-items/matter-collection-types'
import type { MatterExtraction } from './matter-collection-store'
import { z } from 'zod'
import { matterLinkedSessionSchema } from './matter-linked-session-validation'

const id = z.string().trim().min(1).max(1024)
const matterCategorySchema = z.enum(MATTER_CATEGORIES)

const matterTitle = z.string().trim().min(1).max(120)
const matterPeople = z
  .array(z.string().trim().min(1).max(40))
  .max(40)
  .transform((names) => [...new Set(names)])

export const matterUpdateSchema = z.object({
  id,
  revision: z.number().int().positive(),
  title: matterTitle.optional(),
  content: z.string().trim().min(1).max(12000).optional(),
  category: matterCategorySchema.optional(),
  people: matterPeople.optional(),
  status: z.enum(['pending', 'confirmed']).optional(),
  deleted: z.boolean().optional(),
  appendLinkedSession: matterLinkedSessionSchema.optional()
})
export const matterReorganizeSchema = z.object({
  id,
  revision: z.number().int().positive()
})
export const matterMediaLoadSchema = z.object({
  conversationId: id,
  messageId: id,
  mediaId: id
})
export const matterFileRequestSchema = z.object({
  conversationId: id,
  messageId: id,
  source: z.enum(['drive', 'media']),
  resourceId: id,
  fileName: z.string().trim().min(1).max(300).optional(),
  spaceId: id.optional()
})
export const matterEditSchema = z.object({
  id,
  revision: z.number().int().positive(),
  instruction: z.string().trim().min(1).max(4000),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(12000) }))
    .max(20)
})
export const matterSearchSchema = z.object({
  kind: z.enum(['group', 'direct']),
  query: z.string().trim().min(1).max(150)
})
export const matterExtractionSchema = z.object({
  items: z
    .array(
      z.object({
        title: matterTitle.optional(),
        content: z.string().trim().min(1).max(12000),
        category: matterCategorySchema.optional(),
        people: matterPeople.optional(),
        sourceKeys: z.array(id).min(1).max(1000),
        existingId: id.optional(),
        mergeIds: z.array(id).max(200).optional()
      })
    )
    .max(48)
})
export const matterProposalSchema = z.object({
  title: matterTitle.optional(),
  content: z.string().trim().min(1).max(12000),
  category: matterCategorySchema.optional(),
  people: matterPeople.optional(),
  reply: z.string().trim().min(1).max(4000)
})
export const matterReorganizeOutputSchema = z.object({
  title: matterTitle,
  content: z.string().trim().min(1).max(12000),
  category: matterCategorySchema.optional(),
  people: matterPeople.optional()
})

export function parseMatterJson(text: string): unknown {
  return JSON.parse(
    text
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
  )
}

export function decodeMatterExtraction(
  text: string,
  sourceKeys: string[],
  historyKeys: string[] = [],
  pendingItems: CollectedMatter[] = []
): MatterExtraction[] {
  const current = new Map(sourceKeys.map((key, index) => [`m${index + 1}`, key]))
  const references = new Map([
    ...current,
    ...historyKeys.map((key, index) => [`h${index + 1}`, key] as const)
  ])
  const parsed = matterExtractionSchema
    .extend({ processedKeys: z.array(z.string()) })
    .parse(parseMatterJson(text))
  const processed = new Set(parsed.processedKeys)
  if (
    processed.size !== current.size ||
    parsed.processedKeys.length !== current.size ||
    [...current.keys()].some((key) => !processed.has(key))
  ) {
    throw new Error('Agent 没有完整判断本批消息，已保留待重试')
  }
  const eligible = new Map(
    pendingItems
      .filter((item) => item.status === 'pending' && !item.deletedAt && !item.todo)
      .map((item) => [item.id, item])
  )
  return parsed.items.map((item) => {
    if (item.sourceKeys.some((key) => !references.has(key))) {
      throw new Error('Agent 引用了上下文之外的消息，原消息已保留')
    }
    if (!item.sourceKeys.some((key) => current.has(key))) {
      throw new Error('事项必须引用本批消息')
    }
    if (item.existingId && !eligible.has(item.existingId)) {
      throw new Error('只能更新待确认事项')
    }
    if (
      item.mergeIds?.length &&
      (!item.existingId || item.mergeIds.some((id) => !eligible.has(id) || id === item.existingId))
    ) {
      throw new Error('只能合并待确认事项')
    }
    return {
      ...item,
      ...(item.existingId ? { expectedRevision: eligible.get(item.existingId)!.revision } : {}),
      ...(item.mergeIds?.length
        ? {
            mergeRevisions: Object.fromEntries(
              item.mergeIds.map((id) => [id, eligible.get(id)!.revision])
            )
          }
        : {}),
      sourceKeys: [...new Set(item.sourceKeys)].map((key) => {
        const original = references.get(key)
        if (!original) {
          throw new Error('Agent 引用了本批之外的消息，原消息已保留')
        }
        return original
      })
    }
  })
}

export {
  matterSourceSchema,
  matterConfigSchema,
  migrateLegacyMatterConfigModelDefaults,
  loadInitialMatterConfig,
  nextMatterScanAt,
  preserveMatterProgress
} from './matter-collection-config-validation'
