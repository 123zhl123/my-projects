import { useDroppable } from '@dnd-kit/core'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { stubBots } from '../../component-fixtures/fixture-bots'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { useAppStore } from '@/store'
import { setRendererUiLanguage } from '@/i18n/i18n'
import { publishBotGroups } from '@/lib/bot-group-catalog-snapshot'
import { openBotGroupMemberView } from '@/lib/bot-group-member-view-open'
import { ConfirmationDialogProvider } from '../dismiss/confirmation/confirmation-dialog'
import { WorkspaceTabDragLayer } from '../tab-group/WorkspaceTabDragLayer'
import { getTabPaneBodyDroppableId } from '../tab-group/drag/useTabDragSplit'
import TabBar from '../tab-bar/TabBar'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { botGroupMemberViewId } from '../../../../shared/bots/bot-group-member-view'
import type {
  Tab,
  TabGroupLayoutNode
} from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import type { TabSplitDirection } from '../../store/slices/tabs/tabs-slice-contract'

const BOTS: Bot[] = ['项目管理员 Bot', 'kis-console 开发 Bot'].map((name, index) => ({
  id: `split-bot-${index}`,
  name,
  hostId: 'local',
  folder: `split-bot-${index}`,
  folderWorkspaceId: `split-bot-home-${index}`,
  agent: 'codex',
  avatar: null,
  paused: false,
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  linear: null,
  github: null,
  chatSessionId: `split-bot-chat-${index}`,
  sidebarOrder: index,
  createdAt: 1,
  updatedAt: 1
}))
const GROUP: BotGroup = {
  id: 'split-room',
  name: 'EvoBase 研发群',
  hostId: 'local',
  revision: 1,
  folder: 'split-room',
  folderWorkspaceId: 'split-room-home',
  createdAt: 1,
  members: BOTS.map((bot, index) => ({
    botId: bot.id,
    sessionId: `bot-group-member-split-${index}`
  })),
  replyMode: { kind: 'all' },
  threads: []
}
const WORKSPACE = folderWorkspaceKey(GROUP.folderWorkspaceId)
const ROOT = 'split-root-pane'
const TABS: Tab[] = [
  GROUP.id,
  ...BOTS.map((bot, index) =>
    botGroupMemberViewId({
      groupId: GROUP.id,
      botId: bot.id,
      botName: bot.name,
      agent: bot.agent,
      sessionId: GROUP.members[index].sessionId
    })
  )
].map((entityId, index) => ({
  id: `split-tab-${index}`,
  worktreeId: WORKSPACE,
  entityId,
  groupId: ROOT,
  contentType: 'room',
  executionHostId: 'local',
  label: index === 0 ? GROUP.name : BOTS[index - 1].name,
  customLabel: null,
  color: null,
  sortOrder: index,
  createdAt: index
}))
const STORE = {
  folderWorkspaces: [
    makeFolderWorkspace({
      id: GROUP.folderWorkspaceId,
      name: GROUP.name,
      folderPath: '/fixture/split-room'
    })
  ],
  activeWorktreeId: WORKSPACE,
  activeWorkspaceKey: WORKSPACE,
  activeWorkspaceExecutionHostId: 'local' as const,
  activeView: 'terminal' as const,
  activeTabType: 'agent-session' as const,
  activeGroupIdByWorktree: { [WORKSPACE]: ROOT },
  unifiedTabsByWorktree: { [WORKSPACE]: TABS },
  groupsByWorktree: {
    [WORKSPACE]: [
      {
        id: ROOT,
        worktreeId: WORKSPACE,
        activeTabId: TABS[0].id,
        tabOrder: TABS.map((tab) => tab.id)
      }
    ]
  },
  layoutByWorktree: { [WORKSPACE]: { type: 'leaf' as const, groupId: ROOT } },
  fetchFolderWorkspaces: async () => {}
}
function setup(): void {
  stubBots(BOTS, undefined, { results: { 'bots.groups.list': { groups: [GROUP] } } })
  publishBotGroups([GROUP])
  useAppStore.setState((state) =>
    state.settings ? { settings: { ...state.settings, uiLanguage: 'zh' } } : {}
  )
  setRendererUiLanguage('zh')
}
const noop = (): void => {}
function Pane({ groupId, dragging }: { groupId: string; dragging: boolean }): React.JSX.Element {
  const group = useAppStore((state) =>
    state.groupsByWorktree[WORKSPACE]?.find((group) => group.id === groupId)
  )
  const tabs = useAppStore((state) => state.unifiedTabsByWorktree[WORKSPACE])
  const { setNodeRef } = useDroppable({
    id: getTabPaneBodyDroppableId(groupId),
    data: { kind: 'pane-body', worktreeId: WORKSPACE, groupId },
    disabled: !dragging
  })
  const activate = (tabId: string): void => {
    useAppStore.getState().focusGroup(WORKSPACE, groupId)
    useAppStore.getState().activateTab(tabId, { worktreeId: WORKSPACE })
  }
  return (
    <section
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border border-border"
      data-fixture-group-pane={groupId}
    >
      <div className="flex h-8 shrink-0 bg-tab-bar">
        <TabBar
          tabs={[]}
          activeTabId={group?.activeTabId ?? null}
          groupActiveTabId={group?.activeTabId}
          activeTabType="agent-session"
          worktreeId={WORKSPACE}
          groupId={groupId}
          tabBarOrder={group?.tabOrder}
          expandedPaneByTabId={{}}
          showAgentLaunchItems={false}
          onActivate={activate}
          onActivateAgentSession={activate}
          onClose={(id) => useAppStore.getState().closeUnifiedTab(id)}
          onCloseOthers={noop}
          onCloseToRight={noop}
          onCloseToLeft={noop}
          onNewTerminalTab={noop}
          onNewBrowserTab={noop}
          onSetCustomTitle={noop}
          onSetTabColor={noop}
          onTogglePaneExpand={noop}
        />
      </div>
      <div
        ref={setNodeRef}
        className="flex min-h-0 flex-1 items-center justify-center bg-background text-sm text-muted-foreground"
        data-tab-group-body-id={groupId}
        data-worktree-id={WORKSPACE}
      >
        {tabs?.find((tab) => tab.id === group?.activeTabId)?.label}
      </div>
    </section>
  )
}
function Tree({
  node,
  dragging
}: {
  node: TabGroupLayoutNode
  dragging: boolean
}): React.JSX.Element {
  if (node.type === 'leaf') {
    return <Pane groupId={node.groupId} dragging={dragging} />
  }
  return (
    <div
      className="flex min-h-0 min-w-0 flex-1 gap-1"
      style={{ flexDirection: node.direction === 'horizontal' ? 'row' : 'column' }}
    >
      <Tree node={node.first} dragging={dragging} />
      <Tree node={node.second} dragging={dragging} />
    </div>
  )
}
function Split(): React.JSX.Element {
  const layout = useAppStore((state) => state.layoutByWorktree[WORKSPACE])
  return (
    <ConfirmationDialogProvider>
      <WorkspaceTabDragLayer worktreeId={WORKSPACE} enabled>
        {({ isTabDragActive, setDragRootNode }) => (
          <div
            ref={setDragRootNode}
            className="flex bg-background"
            style={{ height: 560, width: 1200 }}
          >
            <Tree node={layout} dragging={isTabDragActive} />
          </div>
        )}
      </WorkspaceTabDragLayer>
    </ConfirmationDialogProvider>
  )
}
async function pause(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 90))
}
async function dragTab(
  frame: HTMLElement,
  tabId: string,
  target: { x: number; y: number }
): Promise<void> {
  const tab = frame.querySelector<HTMLElement>(`[data-tab-id="${tabId}"]`)
  if (!tab) {
    throw new Error('The member tab is not mounted')
  }
  const rect = tab.getBoundingClientRect()
  const start = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  const pointer = (type: string, point: { x: number; y: number }, buttons: number): PointerEvent =>
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      isPrimary: true,
      pointerId: 17,
      pointerType: 'mouse',
      button: 0,
      buttons,
      clientX: point.x,
      clientY: point.y
    })
  tab.dispatchEvent(pointer('pointerdown', start, 1))
  await pause()
  document.dispatchEvent(pointer('pointermove', { x: start.x + 20, y: start.y + 20 }, 1))
  await pause()
  document.dispatchEvent(pointer('pointermove', { x: start.x + 28, y: start.y + 28 }, 1))
  await pause()
  document.dispatchEvent(pointer('pointermove', target, 1))
  await pause()
  document.dispatchEvent(pointer('pointermove', target, 1))
  await pause()
  document.dispatchEvent(pointer('pointerup', target, 0))
  await pause()
}
async function split(frame: HTMLElement, direction: TabSplitDirection): Promise<string> {
  await pause()
  const body = frame.querySelector<HTMLElement>('[data-tab-group-body-id]')!.getBoundingClientRect()
  const target = { x: body.left + body.width / 2, y: body.top + body.height / 2 }
  if (direction === 'left') {
    target.x = body.left + 8
  }
  if (direction === 'right') {
    target.x = body.right - 8
  }
  if (direction === 'up') {
    target.y = body.top + 8
  }
  if (direction === 'down') {
    target.y = body.bottom - 8
  }
  await dragTab(frame, TABS[1].id, target)
  const state = useAppStore.getState()
  const groups = state.groupsByWorktree[WORKSPACE]
  const member = state.unifiedTabsByWorktree[WORKSPACE].find((tab) => tab.id === TABS[1].id)!
  if (groups.length !== 2 || member.groupId === ROOT) {
    throw new Error(`Dragging ${direction} did not create a member split`)
  }
  const pane = frame.querySelector<HTMLElement>(`[data-fixture-group-pane="${member.groupId}"]`)!
  if (
    pane.querySelector('[data-bot-group-chat-tab], [data-bot-group-map-tab]') ||
    pane.querySelectorAll('[data-tab-id]').length !== 1
  ) {
    throw new Error('The member split must show only its own tab')
  }
  if (
    frame.querySelectorAll('[data-bot-group-chat-tab]').length !== 1 ||
    frame.querySelectorAll('[data-bot-group-map-tab]').length !== 1
  ) {
    throw new Error('Keep group navigation in the original pane only')
  }
  const moved = pane.getBoundingClientRect()
  const original = frame
    .querySelector<HTMLElement>(`[data-fixture-group-pane="${ROOT}"]`)!
    .getBoundingClientRect()
  if (
    (direction === 'left' && moved.right > original.left + 1) ||
    (direction === 'right' && moved.left < original.right - 1) ||
    (direction === 'up' && moved.bottom > original.top + 1) ||
    (direction === 'down' && moved.top < original.bottom - 1)
  ) {
    throw new Error('The split appeared on the wrong edge')
  }
  if (member.entityId !== TABS[1].entityId) {
    throw new Error('Splitting must retain the original group session')
  }
  return member.groupId
}
const base = defineFixture({ width: 1200, store: STORE, setup, render: () => <Split /> })
function splitFixture(direction: TabSplitDirection) {
  return defineFixture({
    ...base,
    interact: async (frame) => {
      await split(frame, direction)
    }
  })
}
export const left = splitFixture('left')
export const right = splitFixture('right')
export const up = splitFixture('up')
export const down = splitFixture('down')
export const merged = defineFixture({
  ...base,
  interact: async (frame) => {
    await split(frame, 'right')
    const body = frame
      .querySelector<HTMLElement>(`[data-tab-group-body-id="${ROOT}"]`)!
      .getBoundingClientRect()
    await dragTab(frame, TABS[1].id, {
      x: body.left + body.width / 2,
      y: body.top + body.height / 2
    })
    if (
      useAppStore.getState().groupsByWorktree[WORKSPACE].length !== 1 ||
      frame.querySelectorAll('[data-bot-group-chat-tab]').length !== 1
    ) {
      throw new Error('Merging must keep group navigation and remove the empty pane')
    }
  }
})
export const closed = defineFixture({
  ...base,
  interact: async (frame) => {
    await split(frame, 'right')
    useAppStore.getState().closeUnifiedTab(TABS[1].id)
    await pause()
    const state = useAppStore.getState()
    if (
      state.groupsByWorktree[WORKSPACE].length !== 1 ||
      !state.unifiedTabsByWorktree[WORKSPACE].some((tab) => tab.id === TABS[0].id)
    ) {
      throw new Error('Closing a member view must preserve the group chat')
    }
  }
})
export const reopenedMember = defineFixture({
  ...base,
  interact: async (frame) => {
    const paneId = await split(frame, 'right')
    await openBotGroupMemberView(GROUP, undefined, BOTS[0])
    await pause()
    const state = useAppStore.getState()
    const views = state.unifiedTabsByWorktree[WORKSPACE].filter(
      (tab) => tab.entityId === TABS[1].entityId
    )
    if (
      views.length !== 1 ||
      views[0].groupId !== paneId ||
      state.activeGroupIdByWorktree[WORKSPACE] !== paneId
    ) {
      throw new Error('Reopening must focus the existing member pane without duplication')
    }
  }
})
export const newMember = defineFixture({
  ...base,
  interact: async (frame) => {
    const paneId = await split(frame, 'right')
    useAppStore.getState().closeUnifiedTab(TABS[2].id)
    await openBotGroupMemberView(GROUP, undefined, BOTS[1])
    await pause()
    const state = useAppStore.getState()
    const member = state.unifiedTabsByWorktree[WORKSPACE].find(
      (tab) => tab.entityId === TABS[2].entityId
    )
    if (
      member?.groupId !== ROOT ||
      state.groupsByWorktree[WORKSPACE].find((pane) => pane.id === paneId)?.tabOrder.length !== 1
    ) {
      throw new Error('New member views must open in the main group pane')
    }
  }
})
