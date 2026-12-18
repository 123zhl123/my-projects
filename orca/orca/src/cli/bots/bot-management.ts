import type { Bot } from '../../shared/bot-types'
import { getRequiredStringFlag, getOptionalStringFlag } from '../arguments/flags'
import type { CommandHandler, HandlerContext } from '../dispatch/dispatch'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import { callBots, findBot, formatBot } from './bot'
import { parseBotUpdates, readBotJson } from './bot-config-input'

export async function selectedBot(context: HandlerContext) {
  return findBot(context.client, getRequiredStringFlag(context.flags, 'bot'))
}

async function update(context: HandlerContext, updates: Record<string, unknown>) {
  const bot = await selectedBot(context)
  const result = await callBots<{ bot: Bot }>(context.client, 'bots.update', {
    botId: bot.id,
    updates: parseBotUpdates(updates)
  })
  printResult(result, context.json, (value) => formatBot(value.bot))
}

export const BOT_MANAGEMENT_HANDLERS: Record<string, CommandHandler> = {
  'bot show': async (context) => {
    const bot = await selectedBot(context)
    const result = await callBots<{ bots: Bot[] }>(context.client, 'bots.list')
    const saved = result.result.bots.find((entry) => entry.id === bot.id)
    if (!saved) {
      throw new RuntimeClientError('invalid_argument', 'bot_not_found')
    }
    printResult({ ...result, result: { bot: saved } }, context.json, () =>
      JSON.stringify(saved, null, 2)
    )
  },
  'bot update': async (context) => {
    const updates = await readBotJson(context, 'config')
    for (const key of ['name', 'agent', 'permission-mode'] as const) {
      const value = getOptionalStringFlag(context.flags, key)
      if (value !== undefined) {
        updates[key === 'permission-mode' ? 'permissionMode' : key] = value
      }
    }
    await update(context, updates)
  },
  'bot pause': async (context) => update(context, { paused: true }),
  'bot resume': async (context) => update(context, { paused: false }),
  'bot delete': async (context) => {
    const bot = await selectedBot(context)
    const result = await callBots(context.client, 'bots.delete', {
      botId: bot.id,
      deleteFolder: context.flags.has('delete-folder')
    })
    printResult(
      result,
      context.json,
      () =>
        `Deleted ${bot.name}${context.flags.has('delete-folder') ? ' and its home folder' : '; home folder kept'}.`
    )
  },
  'bot start': async (context) => {
    const bot = await selectedBot(context)
    const result = await callBots<{ sessionId: string }>(context.client, 'bots.chat.open', {
      botId: bot.id
    })
    printResult(result, context.json, (value) => `Home Chat: ${value.sessionId}`)
  },
  'bot api': async (context) => {
    const method = getRequiredStringFlag(context.flags, 'method')
    if (!/^bots\.[A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z][A-Za-z0-9]*)*$/.test(method)) {
      throw new RuntimeClientError('invalid_argument', 'Only bots.* RPC methods are allowed')
    }
    const params = await readBotJson(context, 'params')
    const result = await callBots(
      context.client,
      method,
      Object.keys(params).length ? params : undefined
    )
    printResult(result, context.json, (value) => JSON.stringify(value, null, 2))
  }
}
