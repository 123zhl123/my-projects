import { afterEach, describe, expect, it } from 'vitest'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { BotGroupStore } from './bot-group-store'
import { updateBotGroup } from './bot-group-membership'
import { buildBotChatBase, type BotChatInputs } from './bot-chat-tree-base'
import { BOT_CHAT_NAME } from './bot-home-chat-name'
import { HOME_CHAT_TITLE } from '../../shared/bots/bot-chat-tree-model'
import type { Bot } from '../../shared/bot-types'
import { BotGroupUpdate, type BotGroup } from '../../shared/bots/bot-group'
import type { BotGroupRuntime } from './bot-group-runtime'
import type { AgentSessionConversationView } from '../../shared/agent-session/lifecycle/leases/agent-session-conversation-view'

const databases: OrchestrationDb[] = []
afterEach(() => databases.splice(0).forEach((db) => db.close()))

function createGroupRuntime(bots: Bot[]) {
  const database = new OrchestrationDb(':memory:')
  databases.push(database)
  const store = new BotGroupStore(database.db)
  let changeCount = 0
  const groups = {
    store,
    queues: new Map<string, Promise<void>>(),
    changed: () => {
      changeCount += 1
    },
    runtime: {
      bots: {
        assertEnabled: () => undefined,
        list: () => bots
      }
    }
  } as unknown as BotGroupRuntime
  return { store, groups, changes: () => changeCount }
}

describe('sidebar chat rename persistence', () => {
  it('persists main room homeTitle and topic threadTitle through updateBotGroup', async () => {
    const bot: Bot = {
      id: 'bot-1',
      name: 'Researcher',
      hostId: 'local',
      folder: 'researcher',
      folderWorkspaceId: 'folder-bot-1',
      agent: 'codex',
      avatar: null,
      createdAt: 1,
      updatedAt: 1
    } as Bot
    const { store, groups, changes } = createGroupRuntime([bot])
    const initial: BotGroup = {
      id: 'group-1',
      name: 'Core Team',
      hostId: 'local',
      revision: 1,
      folder: 'core-team',
      folderWorkspaceId: 'folder-group-1',
      createdAt: 1,
      members: [{ botId: 'bot-1', sessionId: 'bot-group-member-main' }],
      consensus: [],
      replyMode: { kind: 'all' },
      threads: [
        {
          id: 'bot-group-thread-1',
          createdAt: 2,
          title: 'Initial topic',
          members: [{ botId: 'bot-1', sessionId: 'bot-group-member-t1' }]
        },
        {
          id: 'bot-group-thread-2',
          createdAt: 3,
          title: 'Other topic',
          members: [{ botId: 'bot-1', sessionId: 'bot-group-member-t2' }]
        }
      ]
    }
    store.put(initial)

    const renamedMain = await updateBotGroup(
      groups,
      BotGroupUpdate.parse({
        groupId: 'group-1',
        revision: 1,
        homeTitle: '  架构总控室  '
      })
    )
    expect(renamedMain.revision).toBe(2)
    expect(renamedMain.homeTitle).toBe('架构总控室')
    expect(store.get('group-1').homeTitle).toBe('架构总控室')

    const renamedTopic = await updateBotGroup(
      groups,
      BotGroupUpdate.parse({
        groupId: 'group-1',
        revision: 2,
        threadTitle: { threadId: 'bot-group-thread-1', title: '发布清单\n对齐' }
      })
    )
    expect(renamedTopic.revision).toBe(3)
    expect(renamedTopic.homeTitle).toBe('架构总控室')
    expect(renamedTopic.threads?.map((thread) => [thread.id, thread.title])).toEqual([
      ['bot-group-thread-1', '发布清单 对齐'],
      ['bot-group-thread-2', 'Other topic']
    ])
    expect(store.get('group-1').threads?.[0].title).toBe('发布清单 对齐')
    expect(changes()).toBe(2)

    await expect(
      updateBotGroup(
        groups,
        BotGroupUpdate.parse({
          groupId: 'group-1',
          revision: 3,
          threadTitle: { threadId: 'missing-thread', title: 'Nope' }
        })
      )
    ).rejects.toThrow('Topic not found.')
  })

  it('keeps default Home Chat label for BOT_CHAT_NAME and shows user-renamed Home Chat titles', () => {
    const database = new OrchestrationDb(':memory:')
    databases.push(database)
    const bot = {
      id: 'bot-1',
      name: 'Orca Bot',
      hostId: 'local',
      folder: 'orca-bot',
      folderWorkspaceId: 'folder-bot-1',
      chatSessionId: '00000000-0000-4000-8000-000000000001',
      agent: 'codex',
      avatar: null,
      createdAt: 1,
      updatedAt: 1
    } as Bot
    const workspaceId = `folder:${bot.folderWorkspaceId}`
    const inputs: BotChatInputs = {
      bot,
      workspaceId,
      links: [],
      automationById: new Map(),
      runs: []
    }
    const makeRecord = (conversationName?: string): AgentSessionConversationView =>
      ({
        sessionId: bot.chatSessionId!,
        provider: 'codex',
        location: { workspaceId, workspaceKind: 'folder', executionHostId: 'local' },
        conversationName,
        conversationNameSource: conversationName ? 'user' : undefined,
        providerHandleChain: [],
        createdAt: 1,
        updatedAt: 2
      }) as unknown as AgentSessionConversationView
    const readerFor = (record: AgentSessionConversationView) => {
      const revision = {}
      return {
        listRecords: () => [record],
        getRecord: (id: string) => (id === record.sessionId ? record : null),
        lineageRevision: () => revision
      } as never
    }
    const ctx = {
      db: database,
      backgroundRuns: {
        botOfLook: () => null,
        botOfTidyUp: () => null
      }
    }

    const defaultHome = makeRecord(BOT_CHAT_NAME)
    const defaultBuild = buildBotChatBase(ctx, readerFor(defaultHome), inputs, [defaultHome])
    expect(defaultBuild.chats.get(bot.chatSessionId!)?.title).toBe(HOME_CHAT_TITLE)

    const renamedHome = makeRecord('日常值班主会话')
    const renamedBuild = buildBotChatBase(ctx, readerFor(renamedHome), inputs, [renamedHome])
    expect(renamedBuild.chats.get(bot.chatSessionId!)?.title).toBe('日常值班主会话')
  })
})
