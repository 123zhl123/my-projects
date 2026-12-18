import { useMemo, type CSSProperties } from 'react'
import type { TabBarItem } from '../model/tab-bar-item-model'
import { renderTabBarItems } from '../model/tab-bar-item-surface'
import type { TabBarItemActions } from '../model/use-tab-bar-item-actions'
import type { TabBarRuntimeModel } from '../model/use-tab-bar-runtime-model'
import type { TabBarProps } from '../tab-bar-props'
import type { DropIndicator } from './drop-indicator'
import { useTabStripOverflowNavigation } from './tab-strip-overflow-navigation'
import { useTabStripScrollMemory } from './tab-strip-scroll-memory'
import { WindowedTabStrip } from './WindowedTabStrip'
import { TabStripTooltipProvider } from './TabStripTooltipProvider'

export function BotWorkspaceTabStrip({
  items,
  props,
  runtime,
  actions,
  activeVisibleTabId,
  dropIndicatorByVisibleId
}: {
  items: TabBarItem[]
  props: TabBarProps
  runtime: TabBarRuntimeModel
  actions: TabBarItemActions
  activeVisibleTabId: string | null
  dropIndicatorByVisibleId: Map<string, DropIndicator>
}): React.JSX.Element {
  const ids = useMemo(() => items.map((item) => item.id), [items])
  const navigation = useTabStripOverflowNavigation({
    activeVisibleTabId,
    activeDockSlotId: activeVisibleTabId,
    slotIds: ids,
    layoutKey: ids.join('|'),
    worktreeId: props.worktreeId
  })
  useTabStripScrollMemory(
    props.groupId,
    props.worktreeId,
    navigation.tabStripRef,
    activeVisibleTabId
  )

  return (
    <WindowedTabStrip
      stripRef={navigation.tabStripRef}
      subscribeToStripResize={navigation.subscribeToStripResize}
      sortableIds={ids}
      activeVisibleTabId={activeVisibleTabId}
      renderStrip={(segments) => (
        <div
          ref={navigation.tabStripRef}
          data-bot-workspace-tabs=""
          data-tab-strip-scroller=""
          className="group/tab-strip terminal-tab-strip flex h-full min-w-36 flex-1 items-stretch overflow-x-auto overflow-y-hidden"
          style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
        >
          <TabStripTooltipProvider>
            {renderTabBarItems({
              items,
              props,
              runtime,
              actions,
              dropIndicatorByVisibleId,
              includeTopTabBorder: false,
              activeClientHostedBrowserRowId: null,
              segments
            })}
          </TabStripTooltipProvider>
        </div>
      )}
    />
  )
}
