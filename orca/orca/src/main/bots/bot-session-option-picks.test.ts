import { describe, expect, it, vi } from 'vitest'
import type { Bot } from '../../shared/bot-types'
import { folderWorkspaceKey } from '../../shared/workspace/identity/workspace-scope'
import { keepSessionPicksOnBot } from './bot-session-option-picks'
import { openEmptyBotChat, type BotChatTreeHost } from './bot-chat-tree-host'

function makeBot(id: string, folderWorkspaceId: string, launch?: Bot['launch']): Bot {
  return {
    id,
    name: `Bot ${id}`,
    hostId: 'local',
    folder: `bot-${id}`,
    folderWorkspaceId,
    agent: 'codex',
    avatar: null,
    paused: false,
    ...(launch ? { launch } : {}),
    notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
    members: [],
    slack: null,
    linear: null,
    github: null,
    chatSessionId: `home-${id}`,
    createdAt: 1,
    updatedAt: 1
  }
}

describe('keepSessionPicksOnBot', () => {
  it('swallows bot private and group member picks without mutating bot.launch', async () => {
    const bot = makeBot('bot-1', 'ws-bot-1', {
      model: 'gpt-5.3-codex',
      options: { effort: 'medium' }
    })
    const update = vi.fn(async () => bot)
    const bots = { enabled: () => true, list: () => [bot], update }
    const homeWorkspace = folderWorkspaceKey(bot.folderWorkspaceId)
    const records = new Map([
      ['private-session', { location: { workspaceId: homeWorkspace } }],
      ['bot-group-member-1', { location: { workspaceId: homeWorkspace } }],
      ['regular-workspace-session', { location: { workspaceId: 'worktree-1' } }]
    ])
    const host = {
      deps: { store: { getConversation: (id: string) => records.get(id) ?? null } }
    } as unknown as Parameters<typeof keepSessionPicksOnBot>[2]

    const mutationFor = (sessionId: string) => ({
      type: 'apply-picks' as const,
      agent: 'codex' as const,
      sessionId,
      picks: [
        { modelId: 'gpt-5.4', optionId: 'model', value: 'gpt-5.4' },
        { modelId: 'gpt-5.4', optionId: 'effort', value: 'high' }
      ]
    })

    await expect(keepSessionPicksOnBot(bots, mutationFor('private-session'), host)).resolves.toBe(
      true
    )
    await expect(
      keepSessionPicksOnBot(bots, mutationFor('bot-group-member-1'), host)
    ).resolves.toBe(true)
    expect(update).not.toHaveBeenCalled()

    await expect(
      keepSessionPicksOnBot(bots, mutationFor('regular-workspace-session'), host)
    ).resolves.toBe(false)
  })
})

describe('openEmptyBotChat', () => {
  it('skips an empty chat whose model or options were temporarily switched away from default', async () => {
    const bot = makeBot('bot-1', 'ws-bot-1', {
      model: 'gpt-5.3-codex',
      options: { effort: 'medium' }
    })
    const homeWorkspace = folderWorkspaceKey(bot.folderWorkspaceId)
    const makeRecord = (sessionId: string, options: Record<string, string>) => ({
      sessionId,
      provider: 'codex',
      location: { workspaceId: homeWorkspace },
      createdAt: 10,
      updatedAt: 10,
      options,
      providerHandleChain: [],
      lifecycle: { state: 'at-rest' as const },
      lease: { runtimeFence: 0, claimStatus: 'idle' as const }
    })
    const switchedId = '11111111-1111-4111-8111-111111111111'
    const defaultId = '22222222-2222-4222-8222-222222222222'
    const records = [
      makeRecord(switchedId, { model: 'gpt-5.4', effort: 'high' }),
      makeRecord(defaultId, {
        model: 'gpt-5.3-codex',
        effort: 'medium',
        permissionMode: 'full-access'
      })
    ]
    const host = {
      bots: () => [bot],
      automations: () => [],
      automationRuns: () => [],
      externalConversations: () => [],
      chatTabs: async () => records.map((record) => ({ sessionId: record.sessionId })),
      sessionRecords: async () => ({
        listRecords: () => records,
        getRecord: (id: string) => records.find((record) => record.sessionId === id) ?? null,
        getConversation: (id: string) => records.find((record) => record.sessionId === id) ?? null
      }),
      db: () => ({
        listBotRequestsForBot: () => [],
        listDispatchesForRootSession: () => [],
        listDispatchesByBot: () => [],
        listDispatchLinksCreatedByAny: () => [],
        listBotConversationActsFor: () => [],
        getBotConversationActsForMany: () => new Map(),
        listSessionParties: () => new Map(),
        readSessionParties: () => new Map()
      }),
      backgroundRuns: { botOfLook: () => null, botOfTidyUp: () => null },
      unreadSessionIds: () => new Set<string>(),
      botWorkspaces: () => []
    } as unknown as BotChatTreeHost

    await expect(
      openEmptyBotChat(host, bot, { model: 'gpt-5.3-codex', effort: 'medium' })
    ).resolves.toBe(defaultId)

    records.pop()
    await expect(
      openEmptyBotChat(host, bot, { model: 'gpt-5.3-codex', effort: 'medium' })
    ).resolves.toBeNull()
  })
})
