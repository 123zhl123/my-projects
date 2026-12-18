import { callerChat } from '../automations/automation-caller-chat'
import type { CommandHandler } from '../dispatch/dispatch'
import { getOptionalStringFlag } from '../arguments/flags'
import { printResult } from '../output/command-result-output'
import type { BotGroup } from '../../shared/bots/bot-group'
import type { BotGroupConsensus } from '../../shared/bots/bot-group-schema'
import { findBot } from './bot'

function required(flags: Map<string, string | boolean>, name: string): string {
  const value = getOptionalStringFlag(flags, name)
  if (!value) {
    throw new Error(`Missing --${name}`)
  }
  return value
}

export const BOT_GROUP_COLLABORATION_HANDLERS: Record<string, CommandHandler> = {
  'bot group document add': async ({ flags, client, json }) => {
    const callerSessionId = callerChat().callerSessionId ?? getOptionalStringFlag(flags, 'session')
    if (!callerSessionId) {
      throw new Error('Run from the group Bot session, or pass --session')
    }
    const result = await client.call<{ path: string }>('bots.groups.document.register', {
      groupId: required(flags, 'group'),
      operationId: required(flags, 'operation'),
      path: required(flags, 'path'),
      callerSessionId
    })
    printResult(result, json, ({ path }) => path)
  },
  'bot group consensus list': async ({ flags, client, json }) => {
    const result = await client.call<{ notes: BotGroupConsensus[] }>('bots.groups.consensus.read', {
      groupId: required(flags, 'group')
    })
    printResult(
      result,
      json,
      ({ notes }) =>
        notes
          .map(
            (note) =>
              `${note.id} [${note.retired ? 'retired' : 'active'}] version=${note.updatedAt} ${note.text}`
          )
          .join('\n') || 'No group consensus.'
    )
  },
  'bot group consensus add': async ({ flags, client, json }) => {
    const operationId = getOptionalStringFlag(flags, 'operation')
    const result = await client.call<{ note: BotGroupConsensus }>('bots.groups.consensus.add', {
      groupId: required(flags, 'group'),
      text: required(flags, 'text'),
      ...(operationId ? { source: { operationId } } : {})
    })
    printResult(result, json, ({ note }) => `${note.id} version=${note.updatedAt} ${note.text}`)
  },
  'bot group consensus update': async ({ flags, client, json }) => {
    const state = getOptionalStringFlag(flags, 'state')
    if (state && state !== 'active' && state !== 'retired') {
      throw new Error('--state takes active or retired')
    }
    const text = getOptionalStringFlag(flags, 'text')
    if (!text && !state) {
      throw new Error('Pass --text or --state')
    }
    const result = await client.call<{ note: BotGroupConsensus }>('bots.groups.consensus.update', {
      groupId: required(flags, 'group'),
      id: required(flags, 'id'),
      updatedAt: Number(required(flags, 'version')),
      ...(text ? { text } : {}),
      ...(state ? { retired: state === 'retired' } : {})
    })
    printResult(
      result,
      json,
      ({ note }) =>
        `${note.id} [${note.retired ? 'retired' : 'active'}] version=${note.updatedAt} ${note.text}`
    )
  },
  'bot group turn': async ({ flags, client, json }) => {
    const result = await client.call<{
      sessionId: string
      viewId: string
      hostId?: string
      folderWorkspaceId?: string
      documents: { name: string; path: string }[]
    }>('bots.groups.turnDetails', {
      groupId: required(flags, 'group'),
      operationId: required(flags, 'operation')
    })
    printResult(
      result,
      json,
      (turn) =>
        `sessionId: ${turn.sessionId}\nviewId: ${turn.viewId}\nhostId: ${turn.hostId ?? 'local'}\nworkspace: ${turn.folderWorkspaceId ?? 'group-home'}\n${turn.documents.map((file) => `${file.name}: ${file.path}`).join('\n')}`
    )
  },
  'bot group manager': async ({ flags, client, json }) => {
    const groupId = required(flags, 'group')
    const {
      result: { groups }
    } = await client.call<{ groups: BotGroup[] }>('bots.groups.list')
    const group = groups.find((group) => group.id === groupId)
    if (!group) {
      throw new Error('Group not found')
    }
    const selector = required(flags, 'bot')
    const managerBotId = selector === 'none' ? null : (await findBot(client, selector)).id
    const result = await client.call<{ group: BotGroup }>('bots.groups.update', {
      groupId,
      revision: group.revision,
      managerBotId
    })
    printResult(result, json, ({ group }) => `managerBotId: ${group.managerBotId ?? 'none'}`)
  }
}
