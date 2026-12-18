import { z } from 'zod'
import { LIGHTWEIGHT_AGENTS } from '../agent-session/lightweight-agents'

export const LightweightAgentList = z.object({}).strict()
export const LightweightAgentCreate = z.object({ agent: z.enum(LIGHTWEIGHT_AGENTS) }).strict()
export const LightweightAgentDirectory = z
  .object({
    agent: z.enum(LIGHTWEIGHT_AGENTS),
    directory: z.string().min(1).max(4096).nullable()
  })
  .strict()
