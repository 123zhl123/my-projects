import { DndContext } from '@dnd-kit/core'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { stubBots } from '../../component-fixtures/fixture-bots'
import { useAppStore } from '@/store'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { useTabGroupWorkspaceModel } from '../tab-group/workspace-model/useTabGroupWorkspaceModel'
import { botChatViewKey, setBotChatViewMode } from '../bots/bot-chat-view-mode'
import type { Bot } from '../../../../shared/bot-types'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import TabBar from './TabBar'
import { ConfirmationDialogProvider } from '../dismiss/confirmation/confirmation-dialog'

const WORKSPACE = 'folder:bot-file-preview'
const GROUP = 'bot-file-pane'
const bot: Bot = {
  id: 'file-preview-bot',
  name: 'orca Bot',
  hostId: 'local',
  folder: 'bot-file-preview',
  folderWorkspaceId: 'bot-file-preview',
  agent: 'codex',
  avatar: null,
  paused: false,
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  linear: null,
  github: null,
  chatSessionId: 'file-preview-chat',
  createdAt: 1,
  updatedAt: 1
}
const chat: Tab = {
  id: 'file-preview-chat-tab',
  entityId: bot.chatSessionId!,
  worktreeId: WORKSPACE,
  groupId: GROUP,
  executionHostId: 'local',
  contentType: 'agent-session',
  agentSessionAgent: 'codex',
  label: '主聊天',
  customLabel: null,
  color: null,
  sortOrder: 0,
  createdAt: 1,
  lastFocusedAt: 1
}

function BotFilesHeader(): React.JSX.Element {
  const groupId = useAppStore((state) => state.activeGroupIdByWorktree[WORKSPACE] ?? GROUP)
  const model = useTabGroupWorkspaceModel({ worktreeId: WORKSPACE, groupId })
  const { commands } = model
  return (
    <DndContext>
      <div className="@container/tab-strip h-10 border border-border bg-tab-bar">
        <TabBar
          key={groupId}
          tabs={model.terminalTabs}
          activeTabId={null}
          agentSessionTabs={model.agentSessionItems}
          editorFiles={model.editorItems}
          groupActiveTabId={model.activeTab?.id}
          activeFileId={model.activeTab?.contentType === 'editor' ? model.activeTab.id : null}
          activeTabType={model.activeTab?.contentType === 'editor' ? 'editor' : 'agent-session'}
          worktreeId={WORKSPACE}
          groupId={groupId}
          expandedPaneByTabId={{}}
          tabBarOrder={model.tabBarOrder}
          showAgentLaunchItems={false}
          onActivate={commands.activateTerminal}
          onActivateFile={commands.activateEditor}
          onActivateAgentSession={commands.activateAgentSession}
          onClose={commands.closeItem}
          onCloseFile={commands.closeItem}
          onCloseOthers={commands.closeOthers}
          onCloseToRight={commands.closeToRight}
          onCloseToLeft={commands.closeToLeft}
          onCloseAllFiles={commands.closeAllEditorTabsInGroup}
          onMakePreviewFilePermanent={commands.makePreviewFilePermanent}
          onPinFile={commands.pinFile}
          onNewTerminalTab={commands.newTerminalTab}
          onNewBrowserTab={commands.newBrowserTab}
          onSetCustomTitle={commands.setTabCustomTitle}
          onSetTabColor={commands.setTabColor}
          onTogglePaneExpand={commands.toggleTerminalPaneExpand}
        />
      </div>
    </DndContext>
  )
}

function fixture(width: number, fileCount = 1, withWorker = false) {
  return defineFixture({
    width,
    store: {
      workspaceSessionReady: true,
      activeWorktreeId: WORKSPACE,
      activeWorkspaceKey: WORKSPACE,
      folderWorkspaces: [
        makeFolderWorkspace({
          id: bot.folderWorkspaceId,
          folderPath: '/preview/bot',
          name: bot.name
        })
      ],
      unifiedTabsByWorktree: { [WORKSPACE]: [chat] },
      groupsByWorktree: {
        [WORKSPACE]: [
          { id: GROUP, worktreeId: WORKSPACE, activeTabId: chat.id, tabOrder: [chat.id] }
        ]
      },
      layoutByWorktree: { [WORKSPACE]: { type: 'leaf', groupId: GROUP } },
      activeGroupIdByWorktree: { [WORKSPACE]: GROUP }
    },
    setup: () => {
      stubBots([bot], undefined, {
        results: {
          'orchestration.sessionWorkers': { workers: [] },
          'session.tabs.activate': null
        }
      })
      setBotChatViewMode(botChatViewKey(bot.hostId, bot.id, chat.entityId), { kind: 'chat' })
      for (let index = 0; index < fileCount; index += 1) {
        const name = index === 0 ? 'MEMORY.md' : `notes-${index}.md`
        useAppStore.getState().openFile(
          {
            worktreeId: WORKSPACE,
            filePath: `/preview/bot/${name}`,
            relativePath: name,
            mode: 'edit',
            language: 'markdown'
          },
          { suppressActiveRuntimeFallback: true }
        )
      }
      if (withWorker) {
        setBotChatViewMode(botChatViewKey(bot.hostId, bot.id, chat.entityId), {
          kind: 'worker',
          dispatchId: 'narrow-worker',
          seed: {
            dispatchId: 'narrow-worker',
            title: '检查 Bot 文件',
            state: 'completed',
            agent: 'codex',
            chatSessionId: 'narrow-worker-chat',
            worktreeId: null,
            host: 'local',
            summary: null,
            startedAt: 1,
            settledAt: 2
          }
        })
      }
    },
    render: () => (
      <ConfirmationDialogProvider>
        <BotFilesHeader />
      </ConfirmationDialogProvider>
    )
  })
}

export const fileOpened = fixture(1000)
export const narrow = fixture(360, 8, true)
