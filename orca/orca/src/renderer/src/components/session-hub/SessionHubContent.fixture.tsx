import { defineFixture } from '../../component-fixtures/component-fixture'
import type { Bot } from '../../../../shared/bot-types'
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'
import { SessionHubContent } from './SessionHubContent'
import { collectBotChatWorkers, type SessionHubExistingSession } from './session-hub-model'

const now = Date.now() - 3 * 60_000
const bot: Bot = {
  id: 'hub-bot',
  hostId: 'local',
  name: '研发主控 Bot',
  folder: 'hub-bot',
  folderWorkspaceId: 'hub-bot-home',
  chatSessionId: 'hub-home',
  agent: 'antigravity',
  avatar: 'badge:dev-lead',
  paused: false,
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  github: null,
  linear: null,
  createdAt: 1,
  updatedAt: 1
}

function makeRoleBot(id: string, name: string, avatar: string): Bot {
  return {
    ...bot,
    id,
    name,
    folder: id,
    folderWorkspaceId: `${id}-home`,
    chatSessionId: `${id}-chat`,
    avatar
  }
}

const orcaDevBot = makeRoleBot('orca-dev-bot', 'orca研发 Bot', 'badge:orca-dev')
const deliveryBot = makeRoleBot('delivery-bot', '交付流程 Bot', 'badge:delivery')
const qaTestBot = makeRoleBot('qa-test-bot', 'EvoBase测试 Bot', 'badge:qa-test')
const devLeadBot = bot
const chat: BotChatTreeChat = {
  chatId: 'hub-home',
  title: '会话中枢优化',
  origin: 'home',
  live: 'needs-you',
  lastActiveAt: now,
  unread: false,
  closed: false,
  running: [
    { key: 'worker-1', title: '验证首帧性能', state: 'needs-you', startedAt: now, agent: 'codex' },
    { key: 'worker-2', title: '检查键盘导航', state: 'running', startedAt: now, agent: 'cfuse' }
  ],
  runningTotal: 2,
  finished: [{ key: 'worker-3', title: '检查实时数据', state: 'done', startedAt: now }],
  finishedTotal: 1,
  failedTotal: 0
}
const sessions: SessionHubExistingSession[] = [
  {
    id: 'hub-bot-session',
    kind: 'bot',
    bot,
    chat,
    title: chat.title,
    ownerName: bot.name,
    statusTier: 'needs_decision',
    unread: true,
    current: false,
    lastActiveAt: now,
    preview: null,
    workers: collectBotChatWorkers(bot, chat, chat.title),
    workerTotal: 3,
    waitingWorkerCount: 1,
    runningWorkerCount: 1
  }
]

export const workers = defineFixture({
  width: 1440,
  render: () => (
    <SessionHubContent
      createTargets={[
        {
          id: 'create-bot',
          kind: 'bot',
          bot,
          label: bot.name,
          subtitle: 'codex',
          disabled: false,
          offline: false
        },
        {
          id: 'create-agent',
          kind: 'agent',
          agent: 'codex',
          label: 'Codex',
          subtitle: null,
          disabled: false,
          unavailable: false,
          checking: false
        }
      ]}
      existingSessions={sessions}
      loadingWorkersForKey={null}
      ensureAllWorkersLoaded={() => {}}
      refreshAgentCatalog={async () => {}}
      closeModal={() => {}}
    />
  )
})

const fourBotSessions: SessionHubExistingSession[] = [
  {
    id: 'session-dev-lead',
    kind: 'bot',
    bot: devLeadBot,
    chat: { ...chat, chatId: 'dev-lead-home', title: '主聊天', live: 'idle' },
    title: '主聊天',
    ownerName: devLeadBot.name,
    statusTier: 'other',
    unread: false,
    current: false,
    lastActiveAt: now,
    preview: null,
    workers: [],
    workerTotal: 0,
    waitingWorkerCount: 0,
    runningWorkerCount: 0
  },
  {
    id: 'session-orca-dev',
    kind: 'bot',
    bot: orcaDevBot,
    chat: { ...chat, chatId: 'orca-dev-home', title: '主聊天', live: 'idle' },
    title: '主聊天',
    ownerName: orcaDevBot.name,
    statusTier: 'other',
    unread: false,
    current: true,
    lastActiveAt: now - 60_000,
    preview: null,
    workers: [],
    workerTotal: 0,
    waitingWorkerCount: 0,
    runningWorkerCount: 0
  },
  {
    id: 'session-delivery',
    kind: 'bot',
    bot: deliveryBot,
    chat: { ...chat, chatId: 'delivery-home', title: '主聊天', live: 'idle' },
    title: '主聊天',
    ownerName: deliveryBot.name,
    statusTier: 'other',
    unread: false,
    current: false,
    lastActiveAt: now - 120_000,
    preview: null,
    workers: [],
    workerTotal: 0,
    waitingWorkerCount: 0,
    runningWorkerCount: 0
  },
  {
    id: 'session-qa-test',
    kind: 'bot',
    bot: qaTestBot,
    chat: { ...chat, chatId: 'qa-test-home', title: '主聊天', live: 'idle' },
    title: '主聊天',
    ownerName: qaTestBot.name,
    statusTier: 'other',
    unread: false,
    current: false,
    lastActiveAt: now - 180_000,
    preview: null,
    workers: [],
    workerTotal: 0,
    waitingWorkerCount: 0,
    runningWorkerCount: 0
  }
]

export const fourBots = defineFixture({
  width: 1280,
  render: () => (
    <SessionHubContent
      createTargets={[orcaDevBot, deliveryBot, qaTestBot, devLeadBot].map((item) => ({
        id: `create-${item.id}`,
        kind: 'bot' as const,
        bot: item,
        label: item.name,
        subtitle: item.agent,
        disabled: false,
        offline: false
      }))}
      existingSessions={fourBotSessions}
      loadingWorkersForKey={null}
      ensureAllWorkersLoaded={() => {}}
      refreshAgentCatalog={async () => {}}
      closeModal={() => {}}
    />
  )
})
