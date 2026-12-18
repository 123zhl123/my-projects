import { defineFixture } from '../../component-fixtures/component-fixture'
import { stubBots } from '../../component-fixtures/fixture-bots'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { useAppStore } from '@/store'
import { setRendererUiLanguage } from '@/i18n/i18n'
import { publishBotGroups } from '@/lib/bot-group-catalog-snapshot'
import { ConfirmationDialogProvider } from '../dismiss/confirmation/confirmation-dialog'
import { SidebarBotsSection } from './SidebarBotsSection'
import { SidebarBotsSplit } from '../sidebar/SidebarBotsSplit'
import { SidebarContentViewport } from '../sidebar/SidebarContentViewport'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { getLineageGroupKey } from '../../../../shared/sidebar-list/sections/group-keys'

const BOTS: Bot[] = [
  'orca 管理员',
  '项目管理员 Bot',
  'kis-console 开发 Bot',
  'PreDev 开发 Bot',
  '评审验收 Bot',
  '部署 Bot'
].map((name, index) => ({
  id: `directory-bot-${index}`,
  name,
  hostId: 'local',
  folder: `directory-bot-${index}`,
  folderWorkspaceId: `directory-fw-${index}`,
  agent: 'codex',
  avatar: null,
  paused: false,
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  linear: null,
  github: null,
  chatSessionId: `directory-home-${index}`,
  sidebarOrder: index,
  createdAt: 1,
  updatedAt: 1
}))
const GROUPS: BotGroup[] = ['EvoBase 研发群', 'Orca 研发群'].map((name, index) => ({
  id: `directory-group-${index}`,
  name,
  hostId: 'local',
  revision: 1,
  folder: `directory-group-${index}`,
  folderWorkspaceId: `directory-group-fw-${index}`,
  createdAt: 1,
  sidebarOrder: index,
  members: [],
  replyMode: { kind: 'all' },
  threads: []
}))
const seedChat = (bot: Bot, index: number): BotChatTreeChat => ({
  chatId: index === 0 ? (bot.chatSessionId ?? `${bot.id}-home`) : `${bot.id}-chat-${index}`,
  title: index === 0 ? '主聊天' : `独立会话 ${index}`,
  origin: index === 0 ? 'home' : 'side',
  live: 'idle',
  lastActiveAt: 100 - index,
  unread: false,
  closed: false,
  running: [],
  runningTotal: 0,
  finished: [],
  finishedTotal: 0,
  failedTotal: 0
})
const HOME = folderWorkspaceKey(BOTS[0].folderWorkspaceId)
const calls: string[] = []
const STORE = {
  sidebarBotsHeight: 380,
  botSidebarView: { sortBy: 'manual' as const, hidePausedBots: false, hideSleepingWorkers: false },
  folderWorkspaces: [...BOTS, ...GROUPS].map((owner) =>
    makeFolderWorkspace({
      id: owner.folderWorkspaceId,
      name: owner.name,
      folderPath: `/fixture/${owner.folder}`
    })
  ),
  collapsedGroups: new Set(
    [...GROUPS, ...BOTS.slice(1)].map((owner) =>
      getLineageGroupKey(folderWorkspaceKey(owner.folderWorkspaceId))
    )
  ),
  fetchFolderWorkspaces: async () => {}
}
function setup(): void {
  calls.length = 0
  const chats = new Map(
    BOTS.map((bot, index) => [
      bot.id,
      Array.from({ length: index === 0 ? 13 : 3 }, (_, at) => seedChat(bot, at))
    ])
  )
  stubBots(BOTS, undefined, {
    results: { 'bots.groups.list': { groups: GROUPS }, 'session.tabs.activate': {} }
  })
  publishBotGroups(GROUPS)
  const runtime = window.api.runtime
  const fallback = runtime.call.bind(runtime)
  Reflect.set(window.api, 'runtime', {
    ...runtime,
    call: async (request: { method: string; params?: { botId?: string; agent?: string } }) => {
      calls.push(request.method)
      if (request.method === 'bots.chatTree') {
        return {
          ok: true,
          result: { chats: chats.get(request.params?.botId ?? '') ?? [], workspaceChats: {} }
        }
      }
      if (request.method === 'bots.session.start') {
        if (request.params?.botId !== BOTS[0].id || request.params?.agent !== 'codex') {
          throw new Error('New chat must use the selected bot and its configured agent')
        }
        const sessionId = 'directory-new-side-chat'
        chats.get(BOTS[0].id)?.push({
          ...seedChat(BOTS[0], 1),
          chatId: sessionId,
          title: '新建的独立会话',
          lastActiveAt: 1000
        })
        const tab: Tab = {
          id: `agent-session:${sessionId}`,
          entityId: sessionId,
          groupId: 'directory-pane',
          worktreeId: HOME,
          contentType: 'agent-session',
          executionHostId: 'local',
          agentSessionAgent: 'codex',
          label: '新建的独立会话',
          customLabel: null,
          color: null,
          sortOrder: 0,
          createdAt: 1
        }
        useAppStore.setState((state) => ({
          unifiedTabsByWorktree: { ...state.unifiedTabsByWorktree, [HOME]: [tab] },
          groupsByWorktree: {
            ...state.groupsByWorktree,
            [HOME]: [{ id: tab.groupId, worktreeId: HOME, activeTabId: tab.id, tabOrder: [tab.id] }]
          }
        }))
        return { ok: true, result: { sessionId } }
      }
      return fallback(request)
    }
  })
  useAppStore.setState((state) =>
    state.settings ? { settings: { ...state.settings, uiLanguage: 'zh' } } : {}
  )
  setRendererUiLanguage('zh')
}
function Sidebar(): React.JSX.Element {
  return (
    <ConfirmationDialogProvider>
      <div
        className="flex flex-col bg-worktree-sidebar text-sidebar-foreground"
        style={{ height: 560, width: 330 }}
      >
        <SidebarContentViewport>
          <SidebarBotsSplit>
            <SidebarBotsSection onOpenBot={() => {}} />
          </SidebarBotsSplit>
          <div className="px-3 py-2 text-xs text-muted-foreground" data-fixture-projects="">
            项目
          </div>
        </SidebarContentViewport>
      </div>
    </ConfirmationDialogProvider>
  )
}
async function ready(frame: HTMLElement): Promise<HTMLElement> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const list = frame.querySelector<HTMLElement>(`[data-bot-directory-chats="${BOTS[0].id}"]`)
    if (list?.querySelectorAll('[data-bot-sidebar-chat]').length === 5) {
      return list
    }
    await new Promise((resolve) => setTimeout(resolve, 30))
  }
  throw new Error('Bot conversations did not load')
}
export const directories = defineFixture({
  width: 330,
  store: STORE,
  setup,
  render: () => <Sidebar />,
  interact: async (frame) => {
    await ready(frame)
  }
})
export const nextPage = defineFixture({
  ...directories,
  interact: async (frame) => {
    const list = await ready(frame)
    Array.from(list.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent === '展开显示')
      ?.click()
    await new Promise((resolve) => setTimeout(resolve, 80))
    if (list.querySelectorAll('[data-bot-sidebar-chat]').length !== 10) {
      throw new Error('Bot directory must reveal only the next five chats')
    }
  }
})
async function openMenu(frame: HTMLElement): Promise<void> {
  await ready(frame)
  const trigger = frame.querySelector<HTMLElement>('[data-bot-directory-menu]')
  trigger?.dispatchEvent(
    new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' })
  )
  trigger?.click()
  await new Promise((resolve) => setTimeout(resolve, 80))
}
export const actionsMenu = defineFixture({ ...directories, width: 650, interact: openMenu })
export const contextMenu = defineFixture({
  ...actionsMenu,
  interact: async (frame) => {
    await openMenu(frame)
    const menuLabels = Array.from(document.querySelectorAll('[role="menuitem"]')).map(
      (item) => item.textContent
    )
    document
      .querySelector('[role="menu"]')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await new Promise((resolve) => setTimeout(resolve, 80))
    frame
      .querySelector('[data-bot-directory] [data-sidebar-directory-header]')
      ?.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, button: 2, clientX: 80, clientY: 160 })
      )
    await new Promise((resolve) => setTimeout(resolve, 80))
    const contextLabels = Array.from(document.querySelectorAll('[role="menuitem"]')).map(
      (item) => item.textContent
    )
    if (menuLabels.length < 7 || JSON.stringify(contextLabels) !== JSON.stringify(menuLabels)) {
      throw new Error('The button and right-click must offer identical bot actions')
    }
  }
})
export const newChat = defineFixture({
  ...directories,
  interact: async (frame) => {
    await ready(frame)
    frame.querySelector<HTMLButtonElement>('[data-bot-directory-new-chat]')?.click()
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (frame.querySelector('[data-bot-sidebar-chat="directory-new-side-chat"]')) {
        break
      }
      await new Promise((resolve) => setTimeout(resolve, 30))
    }
    if (
      !frame.querySelector('[data-bot-sidebar-chat="directory-new-side-chat"]') ||
      !calls.includes('bots.session.start') ||
      calls.includes('bots.chat.reset')
    ) {
      throw new Error('Plus must create a side chat without resetting Home Chat')
    }
    if (!frame.querySelector(`[data-bot-sidebar-chat="${BOTS[0].chatSessionId}"]`)) {
      throw new Error('Home Chat must remain after creating a side chat')
    }
  }
})
export const noOverlap = defineFixture({
  ...directories,
  store: {
    ...STORE,
    collapsedGroups: new Set(
      GROUPS.map((owner) => getLineageGroupKey(folderWorkspaceKey(owner.folderWorkspaceId)))
    )
  },
  interact: async (frame) => {
    await ready(frame)
    const groups = frame.querySelector<HTMLElement>('[data-bot-groups-list]')!
    const botsHeader = frame.querySelector<HTMLElement>('[data-sidebar-section-header="bots"]')!
    const scroll = frame.querySelector<HTMLElement>('[data-bot-directories-scroll]')!
    if (
      groups.getBoundingClientRect().bottom > botsHeader.getBoundingClientRect().top ||
      scroll.scrollHeight <= scroll.clientHeight
    ) {
      throw new Error('Expanded bots must follow the group list in the shared scroll container')
    }
    scroll.scrollTop = scroll.scrollHeight
    await new Promise((resolve) => setTimeout(resolve, 80))
    const last = frame.querySelectorAll<HTMLElement>('[data-bot-directory]').item(BOTS.length - 1)
    const rect = last.getBoundingClientRect()
    const viewport = scroll.getBoundingClientRect()
    if (rect.bottom > viewport.bottom + 1 || rect.top < viewport.top) {
      throw new Error('The final bot must remain reachable by scrolling')
    }
  }
})

const CURRENT_CHAT_TAB: Tab = {
  id: 'directory-current-tab',
  entityId: `${BOTS[0]!.id}-chat-1`,
  groupId: 'directory-pane',
  worktreeId: HOME,
  contentType: 'agent-session',
  executionHostId: 'local',
  agentSessionAgent: 'codex',
  label: '独立会话 1',
  customLabel: null,
  color: null,
  sortOrder: 0,
  createdAt: 1
}
export const currentChat = defineFixture({
  ...directories,
  store: {
    ...STORE,
    activeView: 'terminal',
    activeWorkspaceKey: HOME,
    activeWorktreeId: HOME,
    activeGroupIdByWorktree: { [HOME]: 'directory-pane' },
    groupsByWorktree: {
      [HOME]: [
        {
          id: 'directory-pane',
          worktreeId: HOME,
          activeTabId: CURRENT_CHAT_TAB.id,
          tabOrder: [CURRENT_CHAT_TAB.id]
        }
      ]
    },
    unifiedTabsByWorktree: { [HOME]: [CURRENT_CHAT_TAB] }
  }
})
