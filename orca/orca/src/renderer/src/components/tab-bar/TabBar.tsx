import React, { useCallback, useMemo } from 'react'
import { useTabStripOverflowNavigation } from './strip/tab-strip-overflow-navigation'
import { useTabStripDragScrollHandlers } from './strip/tab-strip-drag-scroll'
import type { TabBarProps } from './tab-bar-props'
import type { TabBarItem } from './model/tab-bar-item-model'
import { useTabBarRuntimeModel } from './model/use-tab-bar-runtime-model'
import { useTabBarCreateMenuController } from './create-menu/use-tab-bar-create-menu-controller'
import { usePluginNewFileMenuOptions } from './create-menu/use-plugin-new-file-menu-options'
import { useTabBarItemProjection } from './model/use-tab-bar-item-projection'
import { renderTabBarSurface } from './strip/tab-bar-surface'
import { useTabBarItemActions } from './model/use-tab-bar-item-actions'
import { useActiveClientHostedBrowserRowId } from '@/runtime/browser/client-hosting/client-hosted-browser-row-state'
import { useEditorGroupFileDropOwner } from '../editor/file-drop/use-editor-group-file-drop-owner'
import { findBotByWorkspace, useBotGroupForWorkspace } from '../bots/bot-workspace'
import { BotPrivateChatTabs } from '../bots/BotPrivateChatTabs'
import { BotWorkspaceTabStrip } from './strip/BotWorkspaceTabStrip'
import { useBotWorkerTopBarContext } from '../bots/use-bot-worker-top-bar-context'
import { homeBotLookupFor } from '../bots/bot-home-tab-order'
import { useBots, useBotsEnabled } from '@/lib/bot-catalog'
import { parseWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { parseBotGroupMemberViewId } from '../../../../shared/bots/bot-group-member-view'
import { useTranslate } from '@/i18n/use-translate'
import { useTabStripScrollMemory } from './strip/tab-strip-scroll-memory'
import type { ClientHostedBrowserRow } from '../../../../shared/browser/client-hosting/client-hosted-browser-rows'
import { buildTabDropIndicators } from './model/tab-bar-item-model'
import {
  findPinnedHomeTabId,
  stripSortableIdsWithoutPinnedHome,
  withPinnedHomeFirst
} from './model/pinned-home-tab'
import { resolveRenderedTabStrip } from './strip/rendered-tab-strip'
import { useAppStore } from '@/store'
import {
  botGroupCreateMenuKey,
  useBotGroupCreateMenuHost
} from '../bots/bot-group-create-menu-host'

const EMPTY_ROWS: readonly ClientHostedBrowserRow[] = []
const itemIdOf = (item: TabBarItem): string => item.id
const idOf = (id: string): string => id

function TabBarInner(props: TabBarProps): React.JSX.Element | null {
  const t = useTranslate()
  const {
    worktreeId,
    groupId,
    terminalOnly = false,
    onNewTerminalTab,
    onNewTerminalWithShell,
    onNewBrowserTab,
    onNewSimulatorTab,
    onNewFileTab,
    onOpenFileTab,
    onPinFile
  } = props
  const runtime = useTabBarRuntimeModel({ worktreeId, groupId })
  const botGroup = useBotGroupForWorkspace(worktreeId)
  const baseCreateMenu = useTabBarCreateMenuController({
    worktreeId,
    resolvedGroupId: runtime.resolvedGroupId,
    showAgentLaunchItems: props.showAgentLaunchItems,
    terminalOnly,
    mobileEmulatorEnabled: runtime.mobileEmulatorEnabled,
    managedBrowserCreationEnabled: runtime.managedBrowserCreationEnabled,
    mobileEmulatorCreationEnabled: runtime.mobileEmulatorCreationEnabled,
    workspaceHasSimulatorTab: runtime.workspaceHasSimulatorTab,
    showWindowsShellMenu: runtime.showWindowsShellMenu,
    projectRuntimeShellMenuMode: runtime.projectRuntimeShellMenuMode,
    defaultWindowsShell: runtime.defaultWindowsShell,
    defaultWindowsPowerShellImplementation: runtime.defaultWindowsPowerShellImplementation,
    agentDetectionTarget: runtime.agentDetectionTarget,
    windowsTerminalCapabilities: runtime.windowsTerminalCapabilities,
    onNewTerminalTab,
    onNewTerminalWithShell,
    onNewBrowserTab,
    onNewSimulatorTab,
    onNewFileTab,
    onOpenFileTab
  })
  const pluginCreateMenu = usePluginNewFileMenuOptions(
    baseCreateMenu.createMenuOptions,
    baseCreateMenu.handleSelectCreateMenuOption,
    runtime.resolvedGroupId
  )
  const createMenu = {
    ...baseCreateMenu,
    createMenuOptions: pluginCreateMenu.menuOptions,
    handleSelectCreateMenuOption: pluginCreateMenu.onSelectMenuOption
  }
  const ownsSidebarMenu = useAppStore(
    (s) =>
      s.activeView === 'terminal' &&
      (s.activeWorkspaceKey ?? s.activeWorktreeId) === worktreeId &&
      (s.activeGroupIdByWorktree[worktreeId] ?? runtime.resolvedGroupId) === runtime.resolvedGroupId
  )
  const botGroupMenuHost = useBotGroupCreateMenuHost(
    botGroup && ownsSidebarMenu ? botGroupCreateMenuKey(botGroup) : null,
    baseCreateMenu.setNewTabMenuOpen
  )
  const projectedItems = useTabBarItemProjection({
    props,
    resolvedGroupId: runtime.resolvedGroupId,
    unifiedTabs: runtime.unifiedTabs,
    unifiedTabByVisibleId: runtime.unifiedTabByVisibleId,
    generatedTabTitlesEnabled: runtime.generatedTabTitlesEnabled,
    statusByRelativePath: runtime.statusByRelativePath
  })
  const botsEnabled = useBotsEnabled()
  const bots = useBots(botsEnabled && parseWorkspaceKey(worktreeId)?.type === 'folder')
  // One catalog subscription: the page's bot (as useBotForWorkspace finds it) and each chat's Home lookup.
  const bot = findBotByWorkspace(bots, worktreeId)
  const resolvedActiveTabId = props.groupActiveTabId ?? props.activeTabId
  const activeTabInGroup = useMemo(
    () =>
      runtime.unifiedTabs.find(
        (tab) => tab.groupId === runtime.resolvedGroupId && tab.id === resolvedActiveTabId
      ),
    [runtime.unifiedTabs, runtime.resolvedGroupId, resolvedActiveTabId]
  )
  const workerBotContext = useBotWorkerTopBarContext({
    enabled: botsEnabled && !bot && !botGroup,
    worktreeId,
    activeTab: activeTabInGroup
  })
  // Each chat asks for the bot on its own host, as its row does, so a mixed-host group never borrows another's Home.
  // Null on a strip no bot calls home (any Git worktree, bots off), which then skips the walk over its tabs.
  const homeBotFor = useMemo(() => homeBotLookupFor(bots, worktreeId), [bots, worktreeId])
  const pinnedHomeId = useMemo(
    () => findPinnedHomeTabId(projectedItems.orderedItems, homeBotFor),
    [projectedItems.orderedItems, homeBotFor]
  )
  // Why memoized: dnd-kit re-renders every tab in a context whose items array changes identity.
  const orderedItems = useMemo(
    () =>
      withPinnedHomeFirst(
        botGroup
          ? projectedItems.orderedItems
              .filter(
                (item) =>
                  item.type !== 'room' || parseBotGroupMemberViewId(item.data.entityId) !== null
              )
              .sort((a, b) => {
                if (a.type !== 'room') {
                  return b.type === 'room' ? 1 : 0
                }
                if (b.type !== 'room') {
                  return -1
                }
                return a.data.createdAt - b.data.createdAt
              })
          : projectedItems.orderedItems,
        pinnedHomeId,
        itemIdOf
      ),
    [projectedItems.orderedItems, pinnedHomeId, botGroup]
  )
  const sortableIds = useMemo(() => {
    if (botGroup) {
      return orderedItems.map(itemIdOf)
    }
    const shown = new Set(orderedItems.map(itemIdOf))
    return withPinnedHomeFirst(
      projectedItems.sortableIds.filter((id) => shown.has(id)),
      pinnedHomeId,
      idOf
    )
  }, [projectedItems.sortableIds, pinnedHomeId, orderedItems, botGroup])
  const reorderedDropIndicators = useMemo(
    () =>
      orderedItems === projectedItems.orderedItems
        ? null
        : buildTabDropIndicators(orderedItems, projectedItems.hoveredInsertion),
    [orderedItems, projectedItems.orderedItems, projectedItems.hoveredInsertion]
  )
  const itemProjection = {
    ...projectedItems,
    orderedItems,
    sortableIds,
    dropIndicatorByVisibleId: reorderedDropIndicators ?? projectedItems.dropIndicatorByVisibleId
  }
  const pinnedSortableIds = useMemo(() => (pinnedHomeId ? [pinnedHomeId] : []), [pinnedHomeId])
  const stripSortableIds = useMemo(
    () => stripSortableIdsWithoutPinnedHome(sortableIds, pinnedHomeId),
    [sortableIds, pinnedHomeId]
  )
  const togglePinned = (item: TabBarItem): void => {
    // pinTab/unpinTab mirror the change to the host for remote-server tabs.
    if (item.isPinned) {
      runtime.unpinTab(item.unifiedTabId)
      return
    }
    if (item.type === 'editor' && onPinFile) {
      onPinFile(item.data.id, item.unifiedTabId)
      return
    }
    runtime.pinTab(item.unifiedTabId)
  }
  const itemActions = useTabBarItemActions({
    props,
    togglePinned,
    toggleTabViewMode: runtime.toggleTabViewMode
  })
  // Read here, not just where the rows render: the real tabs have to know when a row took over.
  const activeClientHostedBrowserRowId = useActiveClientHostedBrowserRowId({
    worktreeId,
    groupId: runtime.resolvedGroupId,
    groupActiveTabId: props.groupActiveTabId ?? null
  })
  const clientHostedBrowserRows = props.clientHostedBrowserRows ?? EMPTY_ROWS
  const slotIds = useMemo(
    () => [...stripSortableIds, ...clientHostedBrowserRows.map((row) => row.browserPageId)],
    [clientHostedBrowserRows, stripSortableIds]
  )
  // Why memoized: the key spans every tab, and a windowed strip re-renders as it scrolls.
  const stripLayoutKey = useMemo(
    () =>
      [
        itemProjection.tabStripLayoutKey,
        ...clientHostedBrowserRows.map((row) => row.browserPageId)
      ].join('|'),
    [clientHostedBrowserRows, itemProjection.tabStripLayoutKey]
  )
  const tabStripNavigation = useTabStripOverflowNavigation({
    activeVisibleTabId: itemProjection.activeVisibleTabId,
    activeDockSlotId: activeClientHostedBrowserRowId ?? itemProjection.activeVisibleTabId,
    layoutKey: stripLayoutKey,
    slotIds,
    worktreeId
  })
  useTabStripScrollMemory(
    groupId,
    worktreeId,
    tabStripNavigation.tabStripRef,
    itemProjection.activeVisibleTabId
  )
  const attachFileDropOwner = useEditorGroupFileDropOwner({ worktreeId, groupId })
  const { clearPendingNewTabMenuFocusOnUnmount } = createMenu
  const surfaceRef = useCallback(
    (node: HTMLDivElement | null) => {
      clearPendingNewTabMenuFocusOnUnmount(node)
      attachFileDropOwner(node)
    },
    [attachFileDropOwner, clearPendingNewTabMenuFocusOnUnmount]
  )
  const tabStripDragScroll = useTabStripDragScrollHandlers(tabStripNavigation.scrollTabStrip, {
    start: tabStripNavigation.tabStripOverflowState.canScrollStart,
    end: tabStripNavigation.tabStripOverflowState.canScrollEnd
  })

  const centeredBot = workerBotContext?.bot ?? (!botGroup ? bot : null)
  const workspaceItems = useMemo(
    () => orderedItems.filter((item) => item.type !== 'agent-session'),
    [orderedItems]
  )
  const hasChatInGroup = runtime.unifiedTabs.some(
    (tab) => tab.groupId === runtime.resolvedGroupId && tab.contentType === 'agent-session'
  )
  if (centeredBot && (hasChatInGroup || workerBotContext)) {
    return (
      <div
        ref={surfaceRef}
        data-bot-chat-tabs=""
        className="flex items-center h-full overflow-hidden flex-1 min-w-0"
      >
        <BotPrivateChatTabs
          bot={centeredBot}
          tabs={runtime.unifiedTabs}
          activeTabId={resolvedActiveTabId}
          editorGroupId={runtime.resolvedGroupId}
          onActivateChat={itemActions.activateAgentSession}
          externalWorker={workerBotContext ?? undefined}
          workspaceTabs={
            workspaceItems.length > 0 ? (
              <BotWorkspaceTabStrip
                items={workspaceItems}
                props={props}
                runtime={runtime}
                actions={itemActions}
                dropIndicatorByVisibleId={itemProjection.dropIndicatorByVisibleId}
                activeVisibleTabId={itemProjection.activeVisibleTabId}
              />
            ) : undefined
          }
        />
      </div>
    )
  }

  return renderTabBarSurface(
    {
      props,
      runtime,
      createMenu,
      itemProjection,
      strip: resolveRenderedTabStrip({
        itemProjection,
        pinnedSortableIds,
        stripSortableIds,
        clientHostedBrowserRows
      }),
      tabStripNavigation,
      tabStripDragScroll,
      activeClientHostedBrowserRowId,
      itemActions,
      surfaceRef,
      bot,
      botGroup,
      botGroupMenuHost
    },
    t
  )
}

export default React.memo(TabBarInner)
