import { useState } from 'react'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { useAppStore } from '@/store'
import { setRendererUiLanguage } from '@/i18n/i18n'
import { DirectoryWorktreeViewport } from './worktree-list/viewport/DirectoryWorktreeViewport'
import { makeWorktree, FIXTURE_REPO } from './worktree-card-slot-fixture-seeds'
import { ConfirmationDialogProvider } from '../dismiss/confirmation/confirmation-dialog'
import type { VirtualizedWorktreeViewportProps } from './worktree-list/viewport/viewport-props'
import type { GroupHeaderRow } from '../../../../shared/sidebar-list/row-types'

const noop = (): void => {}
const REPO = { ...FIXTURE_REPO, displayName: 'PreDevAgents' }
const WORKTREES = Array.from({ length: 12 }, (_, index) => ({
  ...makeWorktree(
    {
      id: `worktree-${index}`,
      name: index === 0 ? 'EI65773800_20261127' : `feature/task-${index}`,
      agents: []
    },
    1_000
  ),
  branch: index === 0 ? 'refs/heads/EI65773800_20261127' : `refs/heads/feature/task-${index}`,
  hostId: 'local' as const,
  isMainWorktree: index === 0,
  createdAt: index === 0 ? 100 : index
})).toReversed()
const HEADER: GroupHeaderRow = {
  type: 'header',
  key: `repo:${REPO.id}`,
  label: REPO.displayName,
  repo: REPO,
  count: WORKTREES.length,
  icon: { kind: 'project' }
}
function Directories(): React.JSX.Element {
  const [collapsedGroups, setCollapsed] = useState(new Set<string>())
  const props: VirtualizedWorktreeViewportProps = {
    rows: [HEADER],
    worktrees: WORKTREES,
    repoMap: new Map([[REPO.id, REPO]]),
    worktreeMap: new Map(WORKTREES.map((worktree) => [worktree.id, worktree])),
    collapsedGroups,
    toggleGroup: (key) =>
      setCollapsed((before) => {
        const next = new Set(before)
        if (next.has(key)) {
          next.delete(key)
        } else {
          next.add(key)
        }
        return next
      }),
    activeWorktreeId: 'worktree-0',
    currentWorktreeId: 'worktree-0',
    activeWorkspaceExecutionHostId: 'local',
    groupBy: 'repo',
    pinnedDisplayPolicy: 'duplicate-in-groups',
    projectOrderBy: 'manual',
    defaultHostId: 'local',
    handleCreateForRepo: noop,
    handleOpenRepoSettings: noop,
    handleOpenWorktreeVisibility: noop,
    handleShowImportedWorktrees: noop,
    handleKeepImportedWorktreesHidden: noop,
    importedWorktreeCardActionState: new Map(),
    handleOpenSuppressExternalWorktreeInbox: noop,
    newExternalWorktreeInboxActionState: new Map(),
    handleRemoveProject: noop,
    handleCreateGroupFromRepo: noop,
    handleMoveProjectToGroup: noop,
    handleRemoveProjectFromGroup: noop,
    handleRenameProjectGroup: noop,
    handleDeleteProjectGroup: noop,
    handleCreateFolderWorkspace: noop,
    activeModal: '',
    pendingRevealWorktree: null,
    pendingRevealSidebarRow: null,
    clearPendingRevealWorktreeId: noop,
    clearPendingRevealSidebarRow: noop,
    agentSendTargetWorktreeId: null,
    folderWorkspaces: [],
    selectedWorktreeIds: new Set(),
    selectedWorktrees: [],
    onSelectionGesture: () => false,
    onImmediateWorktreeActivate: noop,
    onContextMenuSelect: (_event, worktree) => [worktree],
    worktreeLineageById: {},
    childrenByParentIdentity: new Map(),
    allRepoIds: [REPO.id],
    onReorderHostSections: noop,
    onHostDragActiveChange: noop,
    prCache: null,
    hostedReviewCache: null,
    workspaceStatuses: [],
    onMoveWorktreeToStatus: noop,
    onMoveWorktreesToStatus: noop,
    onMoveWorktreesToStatusAtIndex: noop,
    onPinWorktree: noop,
    onPinWorktrees: noop,
    onDropWorktreesOnWorkspaceBoard: noop,
    workspaceBoardOpen: false,
    onWorkspaceBoardDragPreviewStart: noop,
    onWorkspaceBoardDragPreviewCommit: noop,
    onWorkspaceBoardDragPreviewCancel: noop,
    shouldShowWorkspaceBoardDropIndicator: () => false,
    onReorderWorktrees: noop,
    scrollOffsetRef: { current: 0 },
    scrollAnchorRef: { current: null }
  }
  return (
    <ConfirmationDialogProvider>
      <div
        className="flex flex-col bg-worktree-sidebar text-sidebar-foreground"
        style={{ width: 330 }}
      >
        <DirectoryWorktreeViewport {...props} />
      </div>
    </ConfirmationDialogProvider>
  )
}
function setup(): void {
  setRendererUiLanguage('zh')
  useAppStore.setState({ repos: [REPO], worktreesByRepo: { [REPO.id]: WORKTREES } })
}
export const firstPage = defineFixture({ width: 330, setup, render: () => <Directories /> })
export const secondPage = defineFixture({
  ...firstPage,
  interact: async (frame) => {
    const before = frame.querySelectorAll('[data-worktree-id]')
    if (before.length !== 5 || before[0].getAttribute('data-worktree-id') !== 'worktree-0') {
      throw new Error(
        'The initial directory must show five worktrees with the original checkout first'
      )
    }
    Array.from(frame.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent === '展开显示')
      ?.click()
    await new Promise((resolve) => setTimeout(resolve, 100))
    if (frame.querySelectorAll('[data-worktree-id]').length !== 10) {
      throw new Error('Show more must reveal only the next five worktrees')
    }
  }
})
export const refolded = defineFixture({
  ...secondPage,
  interact: async (frame) => {
    await secondPage.interact?.(frame)
    frame.querySelector<HTMLElement>('[data-sidebar-directory-header]')?.click()
    await new Promise((resolve) => setTimeout(resolve, 100))
    if (frame.querySelector('[data-worktree-id]')) {
      throw new Error('Closing the project must hide worktrees')
    }
    frame.querySelector<HTMLElement>('[data-sidebar-directory-header]')?.click()
    await new Promise((resolve) => setTimeout(resolve, 100))
    if (frame.querySelectorAll('[data-worktree-id]').length !== 5) {
      throw new Error('Reopening must restore the first page')
    }
  }
})
