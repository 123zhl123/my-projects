import { BotCreate, BotUpdate } from '../../shared/rpc-contract/bots-params'
import { readTextOrFileFlag } from '../arguments/command-body-input'
import type { HandlerContext } from '../dispatch/dispatch'
import { RuntimeClientError } from '../runtime/connection/types'

export async function readBotJson(
  context: HandlerContext,
  flag: string,
  required = false
): Promise<Record<string, unknown>> {
  const text = await readTextOrFileFlag(context.flags, context.cwd, flag, required)
  if (text === undefined) {
    return {}
  }
  try {
    const value: unknown = JSON.parse(text)
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>
    }
  } catch {
    throw new RuntimeClientError('invalid_argument', `--${flag} must contain a JSON object`)
  }
  throw new RuntimeClientError('invalid_argument', `--${flag} must contain a JSON object`)
}

export function parseBotCreate(value: Record<string, unknown>) {
  const parsed = BotCreate.strict().safeParse(value)
  if (!parsed.success) {
    throw new RuntimeClientError('invalid_argument', parsed.error.message)
  }
  return parsed.data
}

export function parseBotUpdates(value: Record<string, unknown>) {
  const parsed = BotUpdate.shape.updates.safeParse(value)
  if (!parsed.success) {
    throw new RuntimeClientError('invalid_argument', parsed.error.message)
  }
  if (Object.keys(parsed.data).length === 0) {
    throw new RuntimeClientError('invalid_argument', 'Provide at least one configuration field')
  }
  return parsed.data
}
