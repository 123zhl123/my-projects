import { folderIdOfSelector } from '../workspace/identity/workspace-scope'

export const LIGHTWEIGHT_AGENTS = ['codex', 'antigravity'] as const
export type LightweightAgent = (typeof LIGHTWEIGHT_AGENTS)[number]
export type LightweightAgentSettings = {
  lightweightAgentDirectories?: Partial<Record<LightweightAgent, string>>
}

export const LIGHTWEIGHT_AGENT_NAMES: Record<LightweightAgent, string> = {
  codex: 'Codex',
  antigravity: 'Antigravity'
}

export function lightweightAgentWorkspaceId(agent: LightweightAgent, id: string): string {
  return `agent-chat:${agent}:${id}`
}

export function lightweightAgentOfWorkspace(id: string): LightweightAgent | null {
  const folderId = folderIdOfSelector(id) ?? id
  return LIGHTWEIGHT_AGENTS.find((agent) => folderId.startsWith(`agent-chat:${agent}:`)) ?? null
}

export type LightweightAgentChat = {
  sessionId: string
  workspaceId: string
  agent: LightweightAgent
  title: string
  lastActiveAt: number
}

export type LightweightAgentCatalog = {
  chats: LightweightAgentChat[]
  directories: Record<LightweightAgent, string>
}
