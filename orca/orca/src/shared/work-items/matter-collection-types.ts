import type { LightweightAgent } from '../agent-session/lightweight-agents'
import type { MatterTodo } from './matter-todo-source'

export const MATTER_CATEGORIES = ['feature', 'bugfix', 'followup', 'tech_share', 'memo'] as const
export type MatterCategory = (typeof MATTER_CATEGORIES)[number]

export const MATTER_COLLECTION_MODES = ['personal_only', 'all_useful'] as const
export type MatterCollectionMode = (typeof MATTER_COLLECTION_MODES)[number]

export const MATTER_COLLECTION_AGENT_IDS = ['antigravity', 'codex', 'cfuse', 'claude'] as const
export type MatterCollectionAgentId = (typeof MATTER_COLLECTION_AGENT_IDS)[number]

export const DEFAULT_MATTER_COLLECTION_AGENT_ID: MatterCollectionAgentId = 'antigravity'
export const DEFAULT_MATTER_COLLECTION_MODEL = 'gemini-4-hydrogen-high'
export const LEGACY_DEFAULT_MATTER_COLLECTION_AGENT_ID: MatterCollectionAgentId = 'cfuse'
export const LEGACY_DEFAULT_MATTER_COLLECTION_MODEL = 'deepseek-flash-1017'
export const CURRENT_MATTER_MODEL_DEFAULTS_VERSION = 2

export type MatterCollectionModelOption = {
  id: string
  label: string
}

export const MATTER_COLLECTION_ANTIGRAVITY_MODELS: readonly MatterCollectionModelOption[] = [
  { id: 'gemini-4-hydrogen-high', label: 'Gemini 4 Hydrogen (High)' },
  { id: 'gemini-4-hydrogen-xhigh', label: 'Gemini 4 Hydrogen (XHigh)' },
  { id: 'gemini-4-hydrogen-medium', label: 'Gemini 4 Hydrogen (Medium)' },
  { id: 'gemini-4-hydrogen-low', label: 'Gemini 4 Hydrogen (Low)' },
  { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
  { id: 'gemini-4-carbon-high', label: 'Gemini 4 Carbon (High)' },
  { id: 'claude-sonnet-5-5-high', label: 'Claude Sonnet 5.5 (High)' },
  { id: 'claude-opus-5-5-high', label: 'Claude Opus 5.5 (High)' }
]

const ANTIGRAVITY_MODEL_ALIASES: Record<string, string> = {
  'gemini 4 hydrogen high': 'gemini-4-hydrogen-high',
  'gemini 4 hydrogen (high)': 'gemini-4-hydrogen-high',
  'gemini4 hydrogen high': 'gemini-4-hydrogen-high',
  'gemini-4-hydrogen': 'gemini-4-hydrogen-high',
  'gemini 4 hydrogen xhigh': 'gemini-4-hydrogen-xhigh',
  'gemini 4 hydrogen (xhigh)': 'gemini-4-hydrogen-xhigh',
  'gemini 4 hydrogen medium': 'gemini-4-hydrogen-medium',
  'gemini 4 hydrogen (medium)': 'gemini-4-hydrogen-medium',
  'gemini 4 hydrogen low': 'gemini-4-hydrogen-low',
  'gemini 4 hydrogen (low)': 'gemini-4-hydrogen-low'
}

export function normalizeMatterCollectionModelId(
  agentId: MatterCollectionAgentId,
  model: string | undefined
): string {
  const trimmed = model?.trim() ?? ''
  if (!trimmed) {
    return agentId === 'antigravity' ? DEFAULT_MATTER_COLLECTION_MODEL : ''
  }
  if (agentId === 'antigravity') {
    const alias = ANTIGRAVITY_MODEL_ALIASES[trimmed.toLowerCase()]
    if (alias) {
      return alias
    }
  }
  return trimmed
}

export function defaultMatterCollectionModelForAgent(agentId: MatterCollectionAgentId): string {
  if (agentId === 'antigravity') {
    return DEFAULT_MATTER_COLLECTION_MODEL
  }
  if (agentId === 'cfuse') {
    return LEGACY_DEFAULT_MATTER_COLLECTION_MODEL
  }
  return ''
}

export function formatMatterCollectionModelLabel(
  config?: Pick<MatterCollectionConfig, 'agentId' | 'model'> | null
): string {
  const agentId = config?.agentId ?? DEFAULT_MATTER_COLLECTION_AGENT_ID
  const modelId = normalizeMatterCollectionModelId(agentId, config?.model)
  if (agentId === 'antigravity') {
    const preset = MATTER_COLLECTION_ANTIGRAVITY_MODELS.find((entry) => entry.id === modelId)
    return preset?.label ?? (modelId || 'Gemini 4 Hydrogen (High)')
  }
  if (modelId) {
    return modelId
  }
  if (agentId === 'cfuse') {
    return 'CodeFuse 默认模型'
  }
  if (agentId === 'codex') {
    return 'Codex 默认模型'
  }
  return 'Claude Code 默认模型'
}

export type MatterSource = {
  id: string
  name: string
  kind: 'group' | 'direct' | 'todo'
  userId?: string
  scheduled: boolean
  realtime: boolean
  collectionMode?: MatterCollectionMode
  through?: number
  lastSuccessAt?: number
  error?: string
}

export function resolveMatterSourceMode(
  source: Pick<MatterSource, 'kind' | 'collectionMode'>
): MatterCollectionMode {
  return source.collectionMode ?? (source.kind === 'group' ? 'all_useful' : 'personal_only')
}

type MatterLinkedSessionDetails = {
  id: string
  hostId: string
  targetId: string
  targetName: string
  sessionId: string
  sessionTitle: string
  threadId?: string
  mentionBotName?: string
  model?: string
  reasoningEffort?: string
  createdAt: number
}

export type MatterLinkedSession = MatterLinkedSessionDetails &
  (
    | { targetKind: 'bot' | 'group' }
    | { targetKind: 'agent'; agent: LightweightAgent; workspaceId: string }
  )

export type MatterFileSource = 'drive' | 'media'

export type MatterEvidenceAttachment = {
  kind: 'file' | 'image' | 'video' | 'audio'
  source: MatterFileSource
  resourceId: string
  name?: string
  spaceId?: string
  url?: string
}

export type MatterEvidence = {
  sourceKind?: 'todo'
  key: string
  conversationId: string
  conversationName: string
  messageId: string
  senderName: string
  senderUserId?: string
  sentAt: number
  excerpt: string
  quotedMessageId?: string
  url?: string
  attachments?: MatterEvidenceAttachment[]
}

export type CollectedMatter = {
  todo?: MatterTodo
  id: string
  title?: string
  content: string
  category?: MatterCategory
  people?: string[]
  status: 'pending' | 'confirmed'
  sources: MatterEvidence[]
  linkedSessions?: MatterLinkedSession[]
  revision: number
  createdAt: number
  updatedAt: number
  deletedAt?: number
  mergedInto?: string
}

export type MatterCollectionConfig = {
  profile: string
  identity: string
  agentId?: MatterCollectionAgentId
  model?: string
  modelDefaultsVersion?: number
  todoSourceDefaultsVersion?: number
  enabled: boolean
  intervalMinutes: number
  startAt: number
  sources: MatterSource[]
}

export type MatterCollectionSnapshot = {
  config: MatterCollectionConfig
  items: CollectedMatter[]
  running: boolean
  stage: string
  realtimeStatus: string
  error: string
  pendingMessages: number
  retryMessages?: number
  lastScanAt?: number
  nextScanAt?: number
}

export type MatterEditTurn = { role: 'user' | 'assistant'; content: string }
export type MatterEditProposal = {
  title?: string
  content: string
  category?: MatterCategory
  people?: string[]
  reply: string
  revision: number
}
export type MatterMediaAsset = { dataUrl: string; mimeType: string }

export type MatterFileRequest = {
  conversationId: string
  messageId: string
  source: MatterFileSource
  resourceId: string
  fileName?: string
  spaceId?: string
}

export type MatterCachedFile = {
  localPath: string
  fileName: string
  sizeBytes: number
  extension: string
}

export type MatterFileOpenResult = {
  status: 'opened' | 'revealed' | 'failed'
  localPath: string
}

export type MatterFileSaveAsResult =
  | { canceled: true }
  | { canceled: false; destinationPath: string }

export type MatterCollectionApi = {
  account: () => Promise<{ profile: string; identity: string }>
  snapshot: () => Promise<MatterCollectionSnapshot>
  configure: (config: MatterCollectionConfig) => Promise<MatterCollectionSnapshot>
  searchSources: (kind: 'group' | 'direct', query: string) => Promise<MatterSource[]>
  scan: () => Promise<void>
  setEnabled: (enabled: boolean) => Promise<MatterCollectionSnapshot>
  update: (input: {
    id: string
    revision: number
    title?: string
    content?: string
    category?: MatterCategory
    people?: string[]
    status?: 'pending' | 'confirmed'
    deleted?: boolean
    appendLinkedSession?: MatterLinkedSession
  }) => Promise<CollectedMatter>
  reorganize: (input: { id: string; revision: number }) => Promise<CollectedMatter>
  suggestEdit: (input: {
    id: string
    revision: number
    instruction: string
    history: MatterEditTurn[]
  }) => Promise<MatterEditProposal>
  loadMedia: (input: {
    conversationId: string
    messageId: string
    mediaId: string
  }) => Promise<MatterMediaAsset>
  getCachedFile: (input: MatterFileRequest) => Promise<MatterCachedFile | null>
  downloadFile: (input: MatterFileRequest) => Promise<MatterCachedFile>
  openFile: (input: MatterFileRequest) => Promise<MatterFileOpenResult>
  revealFile: (input: MatterFileRequest) => Promise<{ localPath: string }>
  saveFileAs: (input: MatterFileRequest) => Promise<MatterFileSaveAsResult>
  onChanged: (callback: () => void) => () => void
}
