import { botTemplate } from '../../shared/bots/bot-templates'
import type { HandedWorkspace } from '../../shared/bots/bot-made-for-workspaces'
import type {
  RuntimeWorktreePsSummary,
  RuntimeWorktreeRecord
} from '../../shared/worktree/catalog/runtime-worktree-contracts'
import type { CommandHandler } from '../dispatch/dispatch'
import { getOptionalStringFlag, getRepeatedStringFlag } from '../arguments/flags'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import type { RuntimeClient } from '../runtime/client'
import { callBots } from './bot'
import { WORKTREE_PS_SINCE_READ_LIMIT } from '../workspaces/worktree-ps-recent'
import { readWorktreePsAcrossServers } from '../workspaces/worktree-ps-fleet'
import { parseBotCreate, readBotJson } from './bot-config-input'
import { formatBot } from './bot'
import type { Bot } from '../../shared/bot-types'

/** The listed row a selector names, when exactly one does. */
function rowFor(
  rows: RuntimeWorktreePsSummary[],
  selector: string
): RuntimeWorktreePsSummary | undefined {
  const value = selector.replace(/^(id|name):/, '')
  const matches = rows.filter((row) =>
    selector.startsWith('id:')
      ? row.worktreeId === value
      : selector.startsWith('name:')
        ? row.displayName === value
        : row.worktreeId === value || row.displayName === value
  )
  return matches.length === 1 ? matches[0] : undefined
}

async function worktreesOf(client: RuntimeClient, selectors: string[]): Promise<HandedWorkspace[]> {
  if (selectors.length === 0) {
    return []
  }
  // Listed rows cover paired servers too; anything else is resolved here.
  const rows = (await readWorktreePsAcrossServers(client, { limit: WORKTREE_PS_SINCE_READ_LIMIT }))
    .result.worktrees
  const found: HandedWorkspace[] = []
  for (const selector of selectors) {
    const row = rowFor(rows, selector)
    const record = row
      ? { id: row.worktreeId, displayName: row.displayName }
      : (
          await client.call<{ worktree: RuntimeWorktreeRecord }>('worktree.show', {
            worktree: selector
          })
        ).result.worktree
    if (!found.some((entry) => entry.id === String(record.id))) {
      found.push({ id: String(record.id), name: String(record.displayName || selector) })
    }
  }
  return found
}

export const BOT_CREATE_HANDLERS: Record<string, CommandHandler> = {
  'bot create': async (context) => {
    const params = await readBotJson(context, 'config')
    for (const key of ['name', 'agent', 'permission-mode'] as const) {
      const value = getOptionalStringFlag(context.flags, key)
      if (value !== undefined) {
        params[key === 'permission-mode' ? 'permissionMode' : key] = value
      }
    }
    const templateId = getOptionalStringFlag(context.flags, 'template')
    const template = templateId ? botTemplate(templateId) : undefined
    if (templateId && !template) {
      throw new RuntimeClientError('invalid_argument', `Unknown bot template: ${templateId}`)
    }
    const purpose = getOptionalStringFlag(context.flags, 'purpose') ?? template?.line
    if (purpose) {
      params.seed = {
        purpose,
        watches: getOptionalStringFlag(context.flags, 'watches') ?? template?.watches,
        does: getOptionalStringFlag(context.flags, 'does') ?? template?.does,
        reports: getOptionalStringFlag(context.flags, 'reports') ?? template?.reports
      }
    }
    if (template) {
      params.name ??= template.name
      params.fromTemplate = { id: template.id, skills: [...template.skills] }
    }
    const worktrees = await worktreesOf(
      context.client,
      getRepeatedStringFlag(context.flags, 'worktree')
    )
    if (worktrees.length) {
      params.handOff = worktrees
    }
    if (context.flags.has('no-start')) {
      params.startChat = false
    }
    const result = await callBots<{ bot: Bot }>(
      context.client,
      'bots.create',
      parseBotCreate(params)
    )
    printResult(result, context.json, (value) => `Created ${formatBot(value.bot)}`)
  }
}
