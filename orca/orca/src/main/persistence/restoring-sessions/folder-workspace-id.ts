import { randomUUID } from 'node:crypto'
import {
  lightweightAgentWorkspaceId,
  type LightweightAgent
} from '../../../shared/agent-session/lightweight-agents'

export function createFolderWorkspaceId(agent?: LightweightAgent): string {
  return agent ? lightweightAgentWorkspaceId(agent, randomUUID()) : randomUUID()
}
