import { BotGroupConsensusSection } from './BotGroupConsensusSection'
import { useBotGroupFileContexts } from './BotGroupTranscriptOwner'
import { useAppStore } from '@/store'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { createRef, useEffect, useState } from 'react'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { stubBots } from '../../component-fixtures/fixture-bots'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { setRendererUiLanguage } from '@/i18n/i18n'
import { BotGroupTurn } from './BotGroupTurn'
import { BotGroupTranscriptRows } from './bot-group-transcript-rows'
import { BotGroupConsensusEditor, type ConsensusDraft } from './BotGroupConsensusPanel'
import { BotChatLayoutContext } from './bot-chat-layout-context'
import { MessageRow } from '../native-chat/messages/rows/NativeChatMessageRow'
import { NativeChatTranscriptRowStack } from '../native-chat/viewport/virtualization/NativeChatTranscriptItems'
import { buildNativeChatTranscriptSlots } from '../native-chat/conversation/slots/native-chat-transcript-slots'
import { botGroupMemberViewId } from '../../../../shared/bots/bot-group-member-view'
import type { BotGroup, BotGroupTurn as Turn } from '../../../../shared/bots/bot-group'
import type {
  AgentJournalItemBody,
  AgentJournalRenderItem
} from '../../../../shared/agent-session/journal/agent-session-journal-types'
import type { Bot } from '../../../../shared/bot-types'

const bots: Bot[] = ['项目管理员 Bot', '文档开发 Bot'].map((name, index) => ({
  id: `collaboration-bot-${index}`,
  name,
  hostId: 'local',
  folder: `bot-${index}`,
  folderWorkspaceId: `bot-home-${index}`,
  agent: 'codex',
  avatar: null,
  chatSessionId: `home-chat-${index}`,
  paused: false,
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  github: null,
  linear: null,
  createdAt: 1,
  updatedAt: 1
}))
const group: BotGroup = {
  id: 'collaboration-room',
  name: '需求协作群',
  hostId: 'local',
  revision: 1,
  folder: 'room',
  folderWorkspaceId: 'collaboration-home',
  createdAt: 1,
  members: bots.map((bot, index) => ({
    botId: bot.id,
    sessionId: `bot-group-member-collaboration-${index}`
  })),
  replyMode: { kind: 'all' },
  managerBotId: bots[0].id,
  consensus: [
    {
      id: 'initial',
      text: '文档验收通过后再发布。所有文件使用完整路径交付。',
      createdAt: 1,
      updatedAt: 1
    }
  ]
}
const workspace = folderWorkspaceKey(group.folderWorkspaceId)
const viewIds = bots.map((bot, index) =>
  botGroupMemberViewId({
    groupId: group.id,
    botId: bot.id,
    botName: bot.name,
    agent: bot.agent,
    sessionId: group.members[index].sessionId
  })
)
const noOp = (): void => {}
let fixtureGroup = group
function notify(): void {
  window.dispatchEvent(new Event('collaboration-fixture-change'))
}
function setup(): void {
  fixtureGroup = structuredClone(group)
  stubBots(bots)
  Reflect.set(window.api, 'fs', {
    ...window.api.fs,
    stat: async () => ({ size: 128, isDirectory: false, mtime: 1 }),
    pathExists: async () => true
  })
  Reflect.set(window.api, 'shell', {
    ...window.api.shell,
    openFilePath: async (path: string) => {
      window.dispatchEvent(new CustomEvent('collaboration-open-file', { detail: path }))
      return true
    }
  })
  setRendererUiLanguage('zh')
  Reflect.set(window.api, 'runtime', {
    ...window.api.runtime,
    call: async ({ method, params }: { method: string; params: Record<string, unknown> }) => {
      if (method === 'bots.groups.turnDetails') {
        return {
          ok: true,
          result: {
            documents:
              params.operationId === 'collaboration-op-1'
                ? [
                    { name: '本轮验收说明.md', path: '/tmp/orca-chat-validation/本轮验收说明.md' },
                    { name: '需求报告.docx', path: '/tmp/orca-chat-validation/需求报告.docx' }
                  ]
                : []
          }
        }
      }
      if (method === 'bots.groups.consensus.add') {
        fixtureGroup = {
          ...fixtureGroup,
          consensus: [
            ...(fixtureGroup.consensus ?? []),
            {
              id: `note-${Date.now()}`,
              text: String(params.text),
              createdAt: Date.now(),
              updatedAt: Date.now()
            }
          ]
        }
        notify()
        return { ok: true, result: {} }
      }
      if (method === 'bots.groups.consensus.update') {
        fixtureGroup = {
          ...fixtureGroup,
          consensus: fixtureGroup.consensus?.map((note) =>
            note.id === params.id
              ? {
                  ...note,
                  ...(params.text ? { text: String(params.text) } : {}),
                  ...(typeof params.retired === 'boolean' ? { retired: params.retired } : {}),
                  updatedAt: Date.now()
                }
              : note
          )
        }
        notify()
        return { ok: true, result: {} }
      }
      if (method === 'bots.groups.update') {
        fixtureGroup = { ...fixtureGroup, managerBotId: params.managerBotId as string | null }
        notify()
        return { ok: true, result: { group: fixtureGroup } }
      }
      return { ok: true, result: {} }
    }
  })
}
function row(index: number, body: AgentJournalItemBody): AgentJournalRenderItem {
  return {
    itemId: `row-${index}`,
    revision: 1,
    sequence: index,
    observedAt: 1000,
    turnScope: { kind: 'turn', turnItemId: 'turn' },
    body
  }
}
const turns: Turn[] = bots.map((bot, index) => ({
  operationId: `collaboration-op-${index}`,
  botId: bot.id,
  botName: bot.name,
  agent: bot.agent,
  avatar: null,
  sessionId: group.members[index].sessionId,
  frozenItems: [
    row(0, {
      kind: 'turn',
      turnId: 'provider-turn',
      state: 'completed',
      userItemId: 'prompt',
      startedAt: 1000,
      completedAt: 3000,
      outcome: 'success'
    }),
    row(1, {
      kind: 'message',
      role: 'assistant',
      blocks: [
        {
          type: 'text',
          text:
            index === 0
              ? '已确认本轮需求范围。文档开发完成后按本群验收约束进行检查。'
              : '本轮文档已完成并验证。\n\n仅在验收通过后发布，后续修改继续沿用这一约束。'
        }
      ]
    })
  ]
}))
function Collaboration(): React.JSX.Element {
  const activeMember = useAppStore((state) => state.groupsByWorktree[workspace]?.[0]?.activeTabId)
  const [current, setCurrent] = useState(fixtureGroup)
  const fileContexts = useBotGroupFileContexts(bots, current, 'room-tab')
  const [openedPath, setOpenedPath] = useState('')
  useEffect(() => {
    const opened = (event: Event): void => {
      if (event instanceof CustomEvent) {
        setOpenedPath(String(event.detail))
      }
    }
    window.addEventListener('collaboration-open-file', opened)
    return () => window.removeEventListener('collaboration-open-file', opened)
  }, [])
  const [draft, setDraft] = useState<ConsensusDraft | null>(null)
  useEffect(() => {
    const read = (): void => setCurrent(fixtureGroup)
    window.addEventListener('collaboration-fixture-change', read)
    return () => window.removeEventListener('collaboration-fixture-change', read)
  }, [])
  const [rows] = useState(() => new BotGroupTranscriptRows())
  return (
    <div
      className="native-chat-appearance flex h-[680px] bg-background text-foreground"
      data-chat-collaboration-fixture
    >
      <output hidden data-selected-member={activeMember} data-opened-file={openedPath} />
      <BotChatLayoutContext value>
        <main className="scrollbar-sleek min-w-0 flex-1 space-y-6 overflow-auto p-6">
          <div className="border-b border-border pb-3 text-sm font-semibold">需求协作群</div>
          <MessageRow
            message={{
              id: 'owner',
              role: 'user',
              blocks: [{ type: 'text', text: '请完成本轮需求文档，并按群共识验收。' }],
              timestamp: 1000,
              source: 'transcript'
            }}
            expandSignal={false}
            onScrollMessageToTop={noOp}
          />
          {turns.map((turn) => (
            <BotGroupTurn
              key={turn.operationId}
              group={current}
              hostId="local"
              turn={turn}
              files={fileContexts.get(turn.botId) ?? null}
              roomRows={rows}
              roomLinks={{ request: noOp, rootRef: createRef(), onLinkClick: undefined }}
              tabId="collaboration-tab"
              isVisible
              onReply={noOp}
              onStop={noOp}
              onConsensus={(text, operationId) => setDraft({ text, operationId })}
              scrollMessageToTop={noOp}
            />
          ))}
        </main>
      </BotChatLayoutContext>
      <aside className="w-64 shrink-0 overflow-auto border-l border-border p-4">
        <BotGroupConsensusSection group={current} />
      </aside>
      {draft ? (
        <BotGroupConsensusEditor group={current} draft={draft} onClose={() => setDraft(null)} />
      ) : null}
    </div>
  )
}
export const chat = defineFixture({
  width: 1200,
  setup,
  store: {
    folderWorkspaces: [
      ...bots.map((bot) =>
        makeFolderWorkspace({
          id: bot.folderWorkspaceId,
          name: bot.name,
          folderPath: `/tmp/orca-chat-validation/${bot.id}`
        })
      ),
      makeFolderWorkspace({
        id: group.folderWorkspaceId,
        name: group.name,
        folderPath: '/tmp/orca-chat-validation'
      })
    ],
    activeWorktreeId: workspace,
    activeWorkspaceKey: workspace,
    activeWorkspaceExecutionHostId: 'local',
    activeGroupIdByWorktree: { [workspace]: 'collaboration-pane' },
    groupsByWorktree: {
      [workspace]: [
        {
          id: 'collaboration-pane',
          worktreeId: workspace,
          activeTabId: 'room-tab',
          tabOrder: ['room-tab', 'member-0', 'member-1']
        }
      ]
    },
    unifiedTabsByWorktree: {
      [workspace]: [group.id, ...viewIds].map((entityId, index) => ({
        id: index === 0 ? 'room-tab' : `member-${index - 1}`,
        entityId,
        worktreeId: workspace,
        groupId: 'collaboration-pane',
        contentType: 'room',
        executionHostId: 'local',
        label: index ? bots[index - 1].name : group.name,
        customLabel: null,
        color: null,
        sortOrder: index,
        createdAt: index
      }))
    },
    fetchFolderWorkspaces: async () => {}
  },
  render: () => <Collaboration />
})

const privateMessages = [
  {
    id: 'private-owner',
    role: 'user' as const,
    blocks: [{ type: 'text' as const, text: '请检查需求文档。' }],
    timestamp: 1000,
    source: 'transcript' as const
  },
  {
    id: 'private-bot',
    role: 'assistant' as const,
    blocks: [{ type: 'text' as const, text: '需求文档已经检查完成，验收条件与群共识一致。' }],
    timestamp: 2000,
    source: 'transcript' as const
  }
]
const privateSlots = buildNativeChatTranscriptSlots({
  messages: privateMessages,
  turnKeys: ['private-turn', 'private-turn'],
  liveTurnKey: undefined,
  receipts: new Map(),
  turnStatuses: {
    active: null,
    completedByTurn: {
      'private-turn': { thinking: false, startedAt: 1000, workedSeconds: 2, verdict: 'success' }
    }
  },
  expandedTurnKeys: new Set(),
  turnDiffs: new Map(),
  isWorking: false,
  lifecycleWorking: false,
  subagentHeads: []
})
export const privateChat = defineFixture({
  width: 900,
  setup,
  render: () => (
    <div className="native-chat-appearance space-y-5 bg-background p-6">
      <NativeChatTranscriptRowStack
        slots={privateSlots}
        context={{
          turnBot: {
            id: `local:${bots[1].id}`,
            name: bots[1].name,
            src: null,
            fallback: '文',
            showName: true
          },
          expandSignal: false,
          revealedDiff: null,
          taskListPredecessors: new Map(),
          expandedTurnIds: new Set(),
          onToggleExpandedTurn: noOp,
          onScrollMessageToTop: noOp,
          readerAtEnd: () => true,
          onRevealDiff: noOp
        }}
      />
    </div>
  )
})

export const legacyGroup = defineFixture({
  ...chat,
  setup: () => {
    setup()
    fixtureGroup = { ...fixtureGroup, managerBotId: null }
  }
})
