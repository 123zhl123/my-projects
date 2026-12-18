import { readBots } from '@/lib/bot-catalog-snapshot'
import { botOfHomeWorkspace } from '../../../../../../shared/bots/bot-homes'
import type { AppState } from '../../../types'
import { liveLayoutGroupIds, type EditorLinkOpenPlacement } from './editor-open-target-group'
import { isEditorTabContentType } from './editor-tab-content-type'

/** A Bot's chats keep their pane; every file open reuses the neighboring editor pane. */
export function resolveBotEditorOpenPlacement(
  state: AppState,
  workspaceId: string,
  preferredGroupId?: string
): EditorLinkOpenPlacement | null {
  if (state.settings?.botsEnabled === false || !botOfHomeWorkspace(readBots(), workspaceId)) {
    return null
  }
  const tabs = state.unifiedTabsByWorktree[workspaceId] ?? []
  const liveIds = liveLayoutGroupIds(state, workspaceId)
  const chatGroups = new Set(
    tabs.filter((tab) => tab.contentType === 'agent-session').map((tab) => tab.groupId)
  )
  const groups = (state.groupsByWorktree[workspaceId] ?? []).filter((group) =>
    liveIds.has(group.id)
  )
  const source =
    groups.find(
      (group) => group.id === state.activeGroupIdByWorktree[workspaceId] && chatGroups.has(group.id)
    ) ?? groups.find((group) => chatGroups.has(group.id))
  if (!source) {
    return null
  }
  const editorGroups = groups.filter((group) => !chatGroups.has(group.id))
  const editor =
    editorGroups.find((group) => group.id === preferredGroupId) ??
    editorGroups.find((group) =>
      tabs.some((tab) => tab.groupId === group.id && isEditorTabContentType(tab.contentType))
    )
  return editor
    ? { kind: 'group', groupId: editor.id }
    : {
        kind: 'split',
        split: { sourceGroupId: source.id, splitDirection: 'right', activate: false }
      }
}
