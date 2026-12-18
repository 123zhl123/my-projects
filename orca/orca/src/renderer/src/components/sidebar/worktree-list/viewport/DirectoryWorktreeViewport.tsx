import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import {
  SidebarDirectoryHeader,
  SidebarDirectoryMore,
  SIDEBAR_DIRECTORY_PAGE_SIZE
} from '../../SidebarDirectory'
import WorktreeCard from '../../workspace-card/surface/WorktreeCard'
import { getRepoOwnerWorktreeVisibilityDefaults } from '@/store/slices/worktrees/listing/worktree-visibility-defaults-by-host'
import { normalizeRuntimePathForComparison } from '../../../../../../shared/file-access/cross-platform-path'
import { getWorktreeHostIdentity } from '../../../../../../shared/worktree/host-qualified-identity'
import { getRepoExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import { isActiveSidebarWorkspace } from '../../../../../../shared/sidebar-list/selection/active-workspace'
import { folderWorkspaceToWorktree } from '../../../../../../shared/folder-workspaces/folder-workspace-worktree'
import { PINNED_GROUP_KEY } from '../../../../../../shared/sidebar-list/sections/group-keys'
import type { GroupHeaderRow } from '../../../../../../shared/sidebar-list/row-types'
import type { Worktree } from '../../../../../../shared/worktree/types'
import { getWorktreeRevealCollapsedGroupKeys } from '../navigation/worktree-reveal-group-keys'
import { getSidebarRowRevealAncestorKeys } from '../navigation/reveal-ancestors'
import { getRenderRowKey } from '../listing/render-row'
import {
  RepoHeaderCreateWorkspaceButton,
  RepoHeaderProjectActionsMenu,
  type RepoHeaderProjectActions
} from '../rows/repo-header-project-actions'
import {
  ProjectGroupCreateWorkspaceButton,
  ProjectGroupHeaderMenu
} from '../rows/project-group-header-actions'
import { HostSectionHeader } from '../rows/HostSectionHeader'
import { PendingWorktreeRow } from '../rows/PendingWorktreeRow'
import type { VirtualizedWorktreeViewportProps } from './viewport-props'

export function DirectoryWorktreeViewport(
  props: VirtualizedWorktreeViewportProps
): React.JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null)
  const settings = useAppStore((s) => s.settings)
  const defaults = useAppStore((s) => s.worktreeVisibilityDefaultsByHost)
  const actions = useMemo<RepoHeaderProjectActions>(
    () => ({
      getWorktreeVisibilityDefaults: (repo) =>
        getRepoOwnerWorktreeVisibilityDefaults(repo, settings, defaults),
      onOpenRepoSettings: props.handleOpenRepoSettings,
      onOpenWorktreeVisibility: props.handleOpenWorktreeVisibility,
      onCreateGroupFromRepo: props.handleCreateGroupFromRepo,
      onMoveProjectToGroup: props.handleMoveProjectToGroup,
      onRemoveProjectFromGroup: props.handleRemoveProjectFromGroup,
      onRemoveProject: props.handleRemoveProject,
      onCreateForRepo: props.handleCreateForRepo
    }),
    [
      settings,
      defaults,
      props.handleOpenRepoSettings,
      props.handleOpenWorktreeVisibility,
      props.handleCreateGroupFromRepo,
      props.handleMoveProjectToGroup,
      props.handleRemoveProjectFromGroup,
      props.handleRemoveProject,
      props.handleCreateForRepo
    ]
  )

  useLayoutEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = props.scrollOffsetRef.current
    }
  }, [props.scrollOffsetRef])

  useEffect(() => {
    const request = props.pendingRevealWorktree
    const headerRequest = props.pendingRevealSidebarRow
    if (!request && !headerRequest) {
      return
    }
    const target = request
      ? props.worktrees.find(
          (worktree) =>
            worktree.id === request.worktreeId &&
            (!request.executionHostId || worktree.hostId === request.executionHostId)
        )
      : null
    const keys = target
      ? getWorktreeRevealCollapsedGroupKeys({
          occurrencePlan: props.occurrencePlan,
          worktree: target,
          worktrees: props.worktrees,
          worktreeLineageById: props.worktreeLineageById,
          repoMap: props.repoMap,
          defaultHostId: props.defaultHostId,
          hostScopedGroups: props.rows.some((row) => row.type === 'host-header'),
          collapsedGroups: props.collapsedGroups,
          groupBy: 'repo',
          pinnedDisplayPolicy: props.pinnedDisplayPolicy,
          prCache: props.prCache,
          workspaceStatuses: props.workspaceStatuses,
          projectGroups: props.projectGroups ?? [],
          projectGrouping: props.projectGrouping
        })
      : headerRequest
        ? getSidebarRowRevealAncestorKeys({
            rowKey: headerRequest.rowKey,
            repoMap: props.repoMap,
            projectGroups: props.projectGroups ?? [],
            projectGrouping: props.projectGrouping
          })
        : []
    const closed = keys.filter((key) => props.collapsedGroups.has(key))
    if (closed.length) {
      for (const key of closed) {
        props.toggleGroup(key)
      }
      return
    }
    const frame = requestAnimationFrame(() => {
      const selector = request
        ? `[data-worktree-id="${CSS.escape(request.worktreeId)}"]`
        : headerRequest
          ? `[data-directory-key="${CSS.escape(headerRequest.rowKey)}"]`
          : null
      const node = selector ? scrollRef.current?.querySelector(selector) : null
      if (!node) {
        return
      }
      node.scrollIntoView({
        block: 'nearest',
        behavior: request?.behavior ?? headerRequest?.behavior
      })
      if (request) {
        props.clearPendingRevealWorktreeId(request)
      }
      if (headerRequest) {
        props.clearPendingRevealSidebarRow(headerRequest)
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [props])

  return (
    <div
      ref={scrollRef}
      className="worktree-sidebar-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-1 pb-2"
      data-project-directory-list=""
      onScroll={(event) => {
        props.scrollOffsetRef.current = event.currentTarget.scrollTop
      }}
    >
      {props.rows.map((row) => {
        if (row.type === 'host-header') {
          return (
            <HostSectionHeader
              key={getRenderRowKey(row)}
              row={row}
              onToggle={() => props.toggleGroup(row.key)}
            />
          )
        }
        if (row.type !== 'header' || row.key === PINNED_GROUP_KEY) {
          return null
        }
        return (
          <ProjectDirectory
            key={getRenderRowKey(row)}
            header={row}
            viewport={props}
            actions={actions}
          />
        )
      })}
    </div>
  )
}

function directoryWorktrees(
  header: GroupHeaderRow,
  props: VirtualizedWorktreeViewportProps
): Worktree[] {
  if (!header.repo) {
    return props.folderWorkspaces
      .filter(
        (folder) =>
          folder.projectGroupId === header.projectGroup?.id &&
          (!header.hostId || (folder.executionHostId ?? 'local') === header.hostId)
      )
      .map(folderWorkspaceToWorktree)
  }
  const ids = header.worktreeIds ? new Set(header.worktreeIds) : null
  const repos = [header.repo, ...(header.hostRepos?.values() ?? [])]
  const repoIds = new Set(repos.map((repo) => repo.id))
  const checkoutPaths = new Set(repos.map((repo) => normalizeRuntimePathForComparison(repo.path)))
  const hasOriginalCheckout = props.worktrees.some(
    (worktree) =>
      repoIds.has(worktree.repoId) &&
      checkoutPaths.has(normalizeRuntimePathForComparison(worktree.path))
  )
  const originalCheckout = (worktree: Worktree): boolean =>
    hasOriginalCheckout
      ? checkoutPaths.has(normalizeRuntimePathForComparison(worktree.path))
      : worktree.isMainWorktree
  return props.worktrees
    .filter(
      (worktree) =>
        (ids ? ids.has(worktree.id) : repoIds.has(worktree.repoId)) &&
        (!header.hostId || (worktree.hostId ?? 'local') === header.hostId)
    )
    .sort(
      (a, b) =>
        Number(originalCheckout(b)) - Number(originalCheckout(a)) ||
        (a.createdAt ?? 0) - (b.createdAt ?? 0) ||
        a.path.localeCompare(b.path)
    )
}

function ProjectDirectory({
  header,
  viewport: props,
  actions
}: {
  header: GroupHeaderRow
  viewport: VirtualizedWorktreeViewportProps
  actions: RepoHeaderProjectActions
}): React.JSX.Element {
  const collapseKey = header.collapseKey ?? header.key
  const expanded = !props.collapsedGroups.has(collapseKey)
  const label = header.label ?? header.repo?.displayName ?? ''
  const worktrees = directoryWorktrees(header, props)
  const folderGroup =
    header.projectGroup && 'parentPath' in header.projectGroup ? header.projectGroup : null
  return (
    <div
      className="pb-0.5"
      data-directory-key={header.key}
      style={{ paddingLeft: (header.projectGroupDepth ?? 0) * 12 }}
    >
      <SidebarDirectoryHeader
        name={label}
        expanded={expanded}
        onToggle={() => props.toggleGroup(collapseKey)}
        actions={
          header.repo ? (
            <>
              <RepoHeaderProjectActionsMenu
                repo={header.repo}
                hostRepos={header.hostRepos}
                label={label}
                projectGroups={props.projectGroups ?? []}
                actions={actions}
              />
              <RepoHeaderCreateWorkspaceButton
                repo={header.repo}
                label={label}
                pinHost={header.hostId !== undefined}
                onCreateForRepo={props.handleCreateForRepo}
              />
            </>
          ) : folderGroup ? (
            <>
              <ProjectGroupHeaderMenu
                groupId={folderGroup.id}
                hostId={getRepoExecutionHostId(folderGroup)}
                label={label}
                projectGroup={folderGroup}
                onRefreshProjectGroup={props.handleRefreshProjectGroup}
                onRename={props.handleRenameProjectGroup}
                onDelete={props.handleDeleteProjectGroup}
              />
              <ProjectGroupCreateWorkspaceButton
                projectGroup={folderGroup}
                label={label}
                pathStatus={null}
                disabled={!folderGroup.parentPath}
                onCreate={props.handleCreateFolderWorkspace}
              />
            </>
          ) : null
        }
      />
      {expanded ? (
        <ProjectDirectoryChildren header={header} worktrees={worktrees} viewport={props} />
      ) : null}
    </div>
  )
}

function ProjectDirectoryChildren({
  header,
  worktrees,
  viewport: props
}: {
  header: GroupHeaderRow
  worktrees: Worktree[]
  viewport: VirtualizedWorktreeViewportProps
}): React.JSX.Element {
  const t = useTranslate()
  const [shown, setShown] = useState(SIDEBAR_DIRECTORY_PAGE_SIZE)
  const target = props.pendingRevealWorktree
  const targetIndex = target
    ? worktrees.findIndex(
        (worktree) =>
          worktree.id === target.worktreeId &&
          (!target.executionHostId || worktree.hostId === target.executionHostId)
      )
    : -1
  const visibleCount = Math.max(
    shown,
    targetIndex < 0
      ? 0
      : Math.ceil((targetIndex + 1) / SIDEBAR_DIRECTORY_PAGE_SIZE) * SIDEBAR_DIRECTORY_PAGE_SIZE
  )
  useEffect(() => {
    if (visibleCount > shown) {
      setShown(visibleCount)
    }
  }, [shown, visibleCount])
  return (
    <div className="flex min-w-0 flex-col gap-0.5 pl-6" data-directory-children={header.key}>
      {worktrees.slice(0, visibleCount).map((worktree) => {
        const identity = getWorktreeHostIdentity(worktree)
        const active = isActiveSidebarWorkspace(worktree, {
          worktreeId: props.activeWorktreeId,
          hostId: props.activeWorkspaceExecutionHostId
        })
        return (
          <div key={identity} data-worktree-id={worktree.id} data-worktree-host-identity={identity}>
            <WorktreeCard
              worktree={worktree}
              repo={header.repo}
              isActive={active}
              directoryRow
              nativeDragEnabled={false}
              onImmediateActivate={props.onImmediateWorktreeActivate}
              onSelectionGesture={props.onSelectionGesture}
              onContextMenuSelect={props.onContextMenuSelect}
              onWorktreeCardClick={props.onWorktreeCardClick}
            />
          </div>
        )
      })}
      {visibleCount < worktrees.length ? (
        <SidebarDirectoryMore
          onClick={() => setShown(visibleCount + SIDEBAR_DIRECTORY_PAGE_SIZE)}
        />
      ) : null}
      {props.rows.map((row) => {
        if (row.type === 'pending-creation' && row.repo?.id === header.repo?.id) {
          return (
            <PendingWorktreeRow
              key={row.creationId}
              creationId={row.creationId}
              repoName={header.repo?.displayName ?? null}
            />
          )
        }
        if (
          (row.type === 'new-external-worktrees-inbox' ||
            (row.type === 'imported-worktrees-card' && row.placement === 'repo-group')) &&
          row.repo.id === header.repo?.id
        ) {
          return (
            <button
              key={row.key}
              type="button"
              className="h-8 rounded-lg px-2 text-left text-xs text-muted-foreground hover:bg-sidebar-accent"
              onClick={() => props.handleOpenWorktreeVisibility(row.repo)}
            >
              {t('sidebar.directory.reviewWorktrees', '查看其他 worktree')}
            </button>
          )
        }
        return null
      })}
    </div>
  )
}
