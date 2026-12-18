import { DndContext } from '@dnd-kit/core'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { stubBots } from '../../component-fixtures/fixture-bots'
import { publishBotGroups } from '@/lib/bot-group-catalog-snapshot'
import { setRendererUiLanguage } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { ConfirmationDialogProvider } from '../dismiss/confirmation/confirmation-dialog'
import { SidebarBotsSplit } from '../sidebar/SidebarBotsSplit'
import { SidebarBotsSection } from './SidebarBotsSection'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { mascotAvatar } from '../../../../shared/bot-avatar'
import { botGroupMemberViewId } from '../../../../shared/bots/bot-group-member-view'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import TabBar from '../tab-bar/TabBar'

const BOTS: Bot[] = ['项目管理员 Bot', 'kis-console 开发 Bot', '评审验收 Bot'].map(
  (name, index) => ({
    id: `bot-${index}`,
    name,
    hostId: 'local',
    folder: `bot-${index}`,
    folderWorkspaceId: `fw-bot-${index}`,
    agent: 'codex',
    avatar: mascotAvatar('D1'),
    paused: false,
    notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
    members: [],
    slack: null,
    linear: null,
    github: null,
    chatSessionId: `chat-${index}`,
    sidebarOrder: index,
    createdAt: 1,
    updatedAt: 1
  })
)
const GROUP: BotGroup = {
  id: 'evobase',
  name: 'EvoBase 研发群',
  hostId: 'local',
  revision: 1,
  folder: 'evobase',
  folderWorkspaceId: 'fw-evobase',
  createdAt: 1,
  sidebarOrder: 0,
  members: BOTS.map((bot) => ({ botId: bot.id, sessionId: `session-${bot.id}` })),
  replyMode: { kind: 'all' },
  threads: ['检查知识库读取权限', '验证定时任务恢复', '展开侧边栏更多选项'].map((title, index) => ({
    id: `topic-${index}`,
    title,
    createdAt: 10 - index,
    members: []
  }))
}
const OTHER_GROUP: BotGroup = {
  ...GROUP,
  id: 'workbench',
  name: 'Orca 研发群',
  folder: 'workbench',
  folderWorkspaceId: 'fw-workbench',
  sidebarOrder: 1,
  threads: []
}
const WORKSPACE = folderWorkspaceKey(GROUP.folderWorkspaceId)
const PANE = 'group-pane'
const TABS: Tab[] = [GROUP.id, ...(GROUP.threads ?? []).map((thread) => thread.id)].map(
  (roomId, index) => ({
    id: `tab-${roomId}`,
    entityId: roomId,
    groupId: PANE,
    worktreeId: WORKSPACE,
    executionHostId: 'local',
    contentType: 'room',
    label:
      roomId === GROUP.id
        ? GROUP.name
        : (GROUP.threads?.find((thread) => thread.id === roomId)?.title ?? ''),
    customLabel: null,
    color: null,
    sortOrder: index,
    createdAt: index
  })
)
const STORE = {
  sidebarBotsHeight: 1000,
  collapsedGroups: new Set<string>(),
  botSidebarView: { sortBy: 'manual' as const, hidePausedBots: false, hideSleepingWorkers: false },
  folderWorkspaces: [...BOTS, GROUP, OTHER_GROUP].map((owner) =>
    makeFolderWorkspace({
      id: owner.folderWorkspaceId,
      name: owner.name,
      folderPath: `/fixture/${owner.folder}`
    })
  ),
  activeView: 'terminal' as const,
  activeWorkspaceKey: WORKSPACE,
  activeWorktreeId: WORKSPACE,
  activeGroupIdByWorktree: { [WORKSPACE]: PANE },
  groupsByWorktree: {
    [WORKSPACE]: [
      {
        id: PANE,
        worktreeId: WORKSPACE,
        activeTabId: 'tab-topic-0',
        tabOrder: TABS.map((tab) => tab.id)
      }
    ]
  },
  unifiedTabsByWorktree: { [WORKSPACE]: TABS },
  fetchFolderWorkspaces: async () => {}
}

function setup(group: BotGroup = GROUP): void {
  useAppStore.setState((state) =>
    state.settings ? { settings: { ...state.settings, uiLanguage: 'zh' } } : {}
  )
  const created: BotGroup = {
    ...group,
    threads: [{ id: 'new-topic', createdAt: 20, members: [] }, ...(group.threads ?? [])]
  }
  const listed = { groups: [group, OTHER_GROUP] }
  stubBots(BOTS, undefined, {
    results: {
      'bots.groups.list': listed,
      'bots.groups.newThread': { group: created, threadId: 'new-topic' }
    },
    record: ({ method }) => {
      if (method === 'bots.groups.newThread') {
        listed.groups = [created, OTHER_GROUP]
      }
    }
  })
  publishBotGroups(listed.groups)
  setRendererUiLanguage('zh')
}

function Sidebar({ height = 660 }: { height?: number }): React.JSX.Element {
  return (
    <ConfirmationDialogProvider>
      <div
        className="flex flex-col bg-worktree-sidebar text-worktree-sidebar-foreground"
        style={{ height, width: 330 }}
      >
        <SidebarBotsSplit projectsCollapsed>
          <SidebarBotsSection onOpenBot={() => {}} />
        </SidebarBotsSplit>
      </div>
      <div className="hidden">
        <FixtureTabBar />
      </div>
    </ConfirmationDialogProvider>
  )
}

export const expanded = defineFixture({
  width: 330,
  store: STORE,
  setup,
  render: () => <Sidebar />
})
export const shortWindow = defineFixture({
  width: 330,
  store: STORE,
  setup,
  render: () => <Sidebar height={320} />
})
export const collapsedGroup = defineFixture({
  width: 330,
  store: { ...STORE, collapsedGroups: new Set([`lineage:${WORKSPACE}`]) },
  setup,
  render: () => <Sidebar />
})
export const collapsedSections = defineFixture({
  width: 330,
  store: { ...STORE, collapsedGroups: new Set(['bot-groups', 'bots']) },
  setup,
  render: () => <Sidebar />
})
export const switchedTopic = defineFixture({
  width: 330,
  store: STORE,
  setup,
  render: () => <Sidebar />,
  interact: async (frame) => {
    frame.querySelector<HTMLButtonElement>('[data-bot-group-room-id="topic-1"]')?.click()
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
})
export const createdTopic = defineFixture({
  width: 330,
  store: STORE,
  setup,
  render: () => <Sidebar />,
  interact: async (frame) => {
    await openCreateMenu(frame)
    Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'))
      .find((item) => item.textContent?.includes('新建话题'))
      ?.click()
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
})
const noop = (): void => {}
function FixtureTabBar({
  tabs = TABS,
  activeTabId = 'tab-topic-0'
}: {
  tabs?: Tab[]
  activeTabId?: string
}): React.JSX.Element {
  return (
    <DndContext>
      <div className="flex h-10 bg-tab-bar">
        <TabBar
          tabs={[]}
          tabBarOrder={tabs.map((tab) => tab.id)}
          activeTabId={activeTabId}
          activeTabType="agent-session"
          worktreeId={WORKSPACE}
          groupId={PANE}
          expandedPaneByTabId={{}}
          showAgentLaunchItems={false}
          onActivate={noop}
          onActivateAgentSession={noop}
          onClose={noop}
          onCloseOthers={noop}
          onCloseToRight={noop}
          onCloseToLeft={noop}
          onNewTerminalTab={noop}
          onNewBrowserTab={noop}
          onNewFileTab={noop}
          onNewSimulatorTab={noop}
          onOpenEntry={async () => {}}
          onSetCustomTitle={noop}
          onSetTabColor={noop}
          onTogglePaneExpand={noop}
        />
      </div>
    </DndContext>
  )
}
export const roomTabsHidden = defineFixture({
  width: 600,
  store: STORE,
  setup,
  render: () => <FixtureTabBar />
})

async function openCreateMenu(frame: HTMLElement): Promise<void> {
  const trigger = frame.querySelector<HTMLElement>('[data-bot-group-new-topic="evobase"]')
  trigger?.dispatchEvent(
    new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' })
  )
  trigger?.click()
  await new Promise((resolve) => setTimeout(resolve, 300))
}
export const createMenuOpen = defineFixture({
  width: 680,
  store: STORE,
  setup,
  render: () => <Sidebar />,
  interact: openCreateMenu
})
export const inactiveGroupMenuOpen = defineFixture({
  ...createMenuOpen,
  store: {
    ...STORE,
    activeWorkspaceKey: folderWorkspaceKey(OTHER_GROUP.folderWorkspaceId),
    activeWorktreeId: folderWorkspaceKey(OTHER_GROUP.folderWorkspaceId)
  }
})

export const pagedTopics = defineFixture({
  ...expanded,
  setup: () =>
    setup({
      ...GROUP,
      threads: Array.from({ length: 12 }, (_, index) => ({
        id: `topic-${index}`,
        title: `需求讨论 ${index + 1}`,
        createdAt: 20 - index,
        members: []
      }))
    })
})
export const moreTopics = defineFixture({
  ...pagedTopics,
  interact: async (frame) => {
    const topics = frame.querySelector<HTMLElement>('[data-bot-group-topics="evobase"]')
    if (topics?.querySelectorAll('[data-bot-group-room-id]').length !== 5) {
      throw new Error('A group must initially show five conversations')
    }
    Array.from(topics.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent === '展开显示')
      ?.click()
    await new Promise((resolve) => setTimeout(resolve, 100))
    if (topics.querySelectorAll('[data-bot-group-room-id]').length !== 10) {
      throw new Error('Show more must add five conversations without opening the whole group')
    }
  }
})

const MEMBER_TAB: Tab = {
  ...TABS[0]!,
  id: 'member-view-tab',
  entityId: botGroupMemberViewId({
    groupId: GROUP.id,
    botId: BOTS[0]!.id,
    sessionId: 'bot-group-member-fixture',
    botName: BOTS[0]!.name,
    agent: 'codex'
  }),
  label: BOTS[0]!.name,
  sortOrder: 100
}
export const memberTabs = defineFixture({
  width: 800,
  store: { ...STORE, unifiedTabsByWorktree: { [WORKSPACE]: [...TABS, MEMBER_TAB] } },
  setup,
  render: () => <FixtureTabBar tabs={[...TABS, MEMBER_TAB]} activeTabId={MEMBER_TAB.id} />
})
