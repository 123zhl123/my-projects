import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import {
  CURRENT_MATTER_MODEL_DEFAULTS_VERSION,
  DEFAULT_MATTER_COLLECTION_AGENT_ID,
  DEFAULT_MATTER_COLLECTION_MODEL,
  LEGACY_DEFAULT_MATTER_COLLECTION_AGENT_ID,
  LEGACY_DEFAULT_MATTER_COLLECTION_MODEL,
  MATTER_COLLECTION_AGENT_IDS,
  MATTER_COLLECTION_MODES,
  normalizeMatterCollectionModelId,
  type MatterCollectionConfig
} from '../../shared/work-items/matter-collection-types'
import {
  MATTER_TODO_SOURCE_ID,
  MATTER_TODO_DEFAULTS_VERSION,
  defaultMatterTodoSource,
  migrateMatterTodoSourceDefaults
} from '../../shared/work-items/matter-todo-source'

const id = z.string().trim().min(1).max(1024)
const timestamp = z.number().int().positive().max(8640000000000000)
const matterCollectionModeSchema = z.enum(MATTER_COLLECTION_MODES)
export const matterSourceSchema = z
  .object({
    id,
    name: z.string().trim().min(1).max(200),
    kind: z.enum(['group', 'direct', 'todo']),
    userId: id.optional(),
    scheduled: z.boolean(),
    realtime: z.boolean(),
    collectionMode: matterCollectionModeSchema.optional(),
    through: timestamp.optional(),
    lastSuccessAt: timestamp.optional(),
    error: z.string().optional()
  })
  .refine((source) => source.kind !== 'direct' || !source.realtime, '私聊暂仅支持定时读取')
  .refine(
    (source) => source.kind !== 'todo' || (source.id === MATTER_TODO_SOURCE_ID && !source.realtime),
    '待办来源仅支持定时读取'
  )
export const matterConfigSchema = z
  .object({
    profile: z.string().trim().max(300),
    identity: z.string().trim().max(1000),
    agentId: z.enum(MATTER_COLLECTION_AGENT_IDS).default(DEFAULT_MATTER_COLLECTION_AGENT_ID),
    model: z.string().trim().max(200).default(DEFAULT_MATTER_COLLECTION_MODEL),
    modelDefaultsVersion: z.number().int().positive().optional(),
    todoSourceDefaultsVersion: z.number().int().positive().optional(),
    enabled: z.boolean(),
    intervalMinutes: z.number().int().min(5).max(1440),
    startAt: timestamp,
    sources: z.array(matterSourceSchema).max(31)
  })
  .refine(
    (config) =>
      !config.enabled ||
      (/^[^:]+:[^:]+$/.test(config.profile) &&
        (config.identity.length > 0 || config.sources.every((source) => source.kind === 'todo')) &&
        config.sources.length > 0),
    '启用前请选择账号、来源并填写本人称呼'
  )
  .refine(
    (config) => new Set(config.sources.map((source) => source.id)).size === config.sources.length,
    '会话不能重复'
  )
  .refine(
    (config) => config.sources.filter((source) => source.kind !== 'todo').length <= 30,
    '最多添加 30 个聊天来源'
  )

export function migrateLegacyMatterConfigModelDefaults(raw: unknown): {
  config: MatterCollectionConfig
  migrated: boolean
} {
  const record: Record<string, unknown> =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? Object.fromEntries(Object.entries(raw))
      : {}
  const version = typeof record.modelDefaultsVersion === 'number' ? record.modelDefaultsVersion : 0
  let migrated = false
  if (version < CURRENT_MATTER_MODEL_DEFAULTS_VERSION) {
    const rawAgentId = typeof record.agentId === 'string' ? record.agentId.trim() : ''
    const rawModel = typeof record.model === 'string' ? record.model.trim() : ''
    const isLegacyDefault =
      (!rawAgentId || rawAgentId === LEGACY_DEFAULT_MATTER_COLLECTION_AGENT_ID) &&
      (!rawModel || rawModel === LEGACY_DEFAULT_MATTER_COLLECTION_MODEL)
    if (isLegacyDefault) {
      record.agentId = DEFAULT_MATTER_COLLECTION_AGENT_ID
      record.model = DEFAULT_MATTER_COLLECTION_MODEL
    }
    record.modelDefaultsVersion = CURRENT_MATTER_MODEL_DEFAULTS_VERSION
    migrated = true
  }
  const parsed = matterConfigSchema.parse(record)
  const agentId = parsed.agentId ?? DEFAULT_MATTER_COLLECTION_AGENT_ID
  const normalizedModel = normalizeMatterCollectionModelId(agentId, parsed.model)
  if (normalizedModel !== parsed.model) {
    migrated = true
  }
  return {
    config: {
      ...parsed,
      agentId,
      model: normalizedModel,
      modelDefaultsVersion: parsed.modelDefaultsVersion ?? CURRENT_MATTER_MODEL_DEFAULTS_VERSION
    },
    migrated
  }
}

export function loadInitialMatterConfig(
  database: {
    hasConfig?: () => boolean
    config: () => unknown
    configure: (config: MatterCollectionConfig) => void
  },
  directory: string
): MatterCollectionConfig {
  const hadStoredConfig = database.hasConfig?.() ?? false
  let { config, migrated } = migrateLegacyMatterConfigModelDefaults(database.config())
  const todoMigration = migrateMatterTodoSourceDefaults(config)
  config = todoMigration.config
  migrated ||= todoMigration.migrated
  const bootstrap = join(directory, 'matter-collection-bootstrap.json')
  if (!config.profile && existsSync(bootstrap)) {
    const fromBootstrap = migrateLegacyMatterConfigModelDefaults(
      JSON.parse(readFileSync(bootstrap, 'utf8'))
    )
    config = migrateMatterTodoSourceDefaults(fromBootstrap.config).config
    database.configure(config)
  } else if (migrated && (hadStoredConfig || Boolean(config.profile))) {
    database.configure(config)
  }
  return config
}

export function nextMatterScanAt(config: MatterCollectionConfig, now = Date.now()): number {
  const catchingUp = config.sources.some(
    (source) =>
      (source.scheduled || source.realtime) &&
      !source.error &&
      (source.through ?? 0) < now - 31 * 60000
  )
  return now + (catchingUp ? 60000 : config.intervalMinutes * 60000)
}

export function preserveMatterProgress(
  config: MatterCollectionConfig,
  previous: MatterCollectionConfig
) {
  return config.sources.map((source) => {
    const old =
      previous.profile === config.profile &&
      (source.kind === 'todo' || previous.startAt === config.startAt)
        ? previous.sources.find(
            (item) =>
              item.id === source.id &&
              item.kind === source.kind &&
              (source.kind === 'todo' ||
                (item.scheduled === source.scheduled && item.realtime === source.realtime))
          )
        : undefined
    return {
      ...source,
      through: old?.through,
      lastSuccessAt: old?.lastSuccessAt,
      error: undefined
    }
  })
}

export function defaultMatterCollectionConfig(): MatterCollectionConfig {
  return {
    profile: '',
    identity: '',
    agentId: DEFAULT_MATTER_COLLECTION_AGENT_ID,
    model: DEFAULT_MATTER_COLLECTION_MODEL,
    modelDefaultsVersion: CURRENT_MATTER_MODEL_DEFAULTS_VERSION,
    enabled: false,
    intervalMinutes: 30,
    startAt: Date.now() - 86400000,
    sources: [defaultMatterTodoSource()],
    todoSourceDefaultsVersion: MATTER_TODO_DEFAULTS_VERSION
  }
}

export function isMatterCollectionConfigured(
  config: Pick<MatterCollectionConfig, 'profile' | 'identity' | 'sources'>
): boolean {
  return Boolean(
    config.profile &&
    config.sources.length &&
    (config.identity || config.sources.every((source) => source.kind === 'todo'))
  )
}

export function parseMatterCollectionConfig(input: unknown): MatterCollectionConfig {
  const parsed = matterConfigSchema.parse(input)
  const agentId = parsed.agentId ?? DEFAULT_MATTER_COLLECTION_AGENT_ID
  return {
    ...parsed,
    agentId,
    model: normalizeMatterCollectionModelId(agentId, parsed.model),
    modelDefaultsVersion: CURRENT_MATTER_MODEL_DEFAULTS_VERSION,
    todoSourceDefaultsVersion: MATTER_TODO_DEFAULTS_VERSION
  }
}

export function matterSourceErrors(config: MatterCollectionConfig): string {
  return config.sources
    .filter((source) => source.error)
    .map((source) => `${source.name}：${source.error}`)
    .join('\n')
}
