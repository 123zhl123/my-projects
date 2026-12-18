import { defineFixture } from '../../component-fixtures/component-fixture'
import { stubBots } from '../../component-fixtures/fixture-bots'
import { useAppStore } from '@/store'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { useBotChatIdentity } from './use-bot-chat-identity'
import { NativeChatTranscriptRowStack } from '../native-chat/viewport/virtualization/NativeChatTranscriptItems'
import { buildNativeChatTranscriptSlots } from '../native-chat/conversation/slots/native-chat-transcript-slots'
import type { Bot } from '../../../../shared/bot-types'

const bot: Bot = {
  id: 'identity-bot',
  name: '分支聊天验证 Bot',
  hostId: 'local',
  folder: 'identity',
  folderWorkspaceId: 'identity-home',
  agent: 'codex',
  avatar: null,
  chatSessionId: 'identity-main',
  paused: false,
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  github: null,
  linear: null,
  createdAt: 1,
  updatedAt: 1
}
const slots = buildNativeChatTranscriptSlots({
  messages: [
    {
      id: 'owner',
      role: 'user',
      blocks: [{ type: 'text', text: '检查这一份文档。' }],
      timestamp: 1000,
      source: 'transcript'
    },
    {
      id: 'bot',
      role: 'assistant',
      blocks: [{ type: 'text', text: '本轮文档检查完成。' }],
      timestamp: 2000,
      source: 'transcript'
    }
  ],
  turnKeys: ['turn', 'turn'],
  liveTurnKey: undefined,
  receipts: new Map(),
  turnStatuses: {
    active: null,
    completedByTurn: {
      turn: { thinking: false, startedAt: 1000, workedSeconds: 1, verdict: 'success' }
    }
  },
  expandedTurnKeys: new Set(),
  turnDiffs: new Map(),
  isWorking: false,
  lifecycleWorking: false,
  subagentHeads: []
})
const noOp = (): void => {}
function Chat({ sessionId }: { sessionId: string }): React.JSX.Element {
  const owner = useBotChatIdentity('folder:identity-home', sessionId, { kind: 'local' })
  return (
    <div
      className="native-chat-appearance space-y-4 bg-background p-6 text-foreground"
      data-identity-session={sessionId}
    >
      <NativeChatTranscriptRowStack
        slots={slots}
        context={{
          turnBot: owner
            ? {
                id: `${owner.hostId}:${owner.id}`,
                name: owner.name,
                fallback: '验',
                src: null,
                showName: true
              }
            : null,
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
}
const base = {
  width: 900,
  store: {
    folderWorkspaces: [
      makeFolderWorkspace({
        id: bot.folderWorkspaceId,
        name: bot.name,
        folderPath: '/tmp/identity-home'
      })
    ]
  },
  setup: () => {
    stubBots([bot])
    const settings = useAppStore.getState().settings
    if (settings) {
      useAppStore.setState({ settings: { ...settings, botsEnabled: true } })
    }
  }
}
export const main = defineFixture({ ...base, render: () => <Chat sessionId="identity-main" /> })
export const branch = defineFixture({ ...base, render: () => <Chat sessionId="identity-branch" /> })
