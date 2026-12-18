import * as z from 'zod'
import { BOT_AGENTS } from '../bot-types'

export const WORKBENCH_BOT_AGENTS = ['codex', 'antigravity'] as const

export type WorkbenchBotAgentKind = (typeof WORKBENCH_BOT_AGENTS)[number]

export const WORKBENCH_BOT_AGENT_MESSAGE = 'Orca 目前支持 Codex 和 Antigravity Bot。'

export function isWorkbenchBotAgent(agent: string): agent is WorkbenchBotAgentKind {
  return WORKBENCH_BOT_AGENTS.some((entry) => entry === agent)
}

export const WorkbenchBotAgent = z
  .enum(BOT_AGENTS)
  .refine((agent): boolean => isWorkbenchBotAgent(agent), WORKBENCH_BOT_AGENT_MESSAGE)
