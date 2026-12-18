import { resolveHttpLinkBrowserPlacement } from '@/lib/browser/navigation/http-link-browser-placement'
import type { AppState } from '@/store/types'
import type { CreateBrowserTabOptions } from '../browser-slice-contract'

export function browserTabDefaultPlacement(
  state: AppState,
  worktreeId: string,
  options?: CreateBrowserTabOptions,
  sourceGroupId = state.activeGroupIdByWorktree[worktreeId]
): CreateBrowserTabOptions | undefined {
  if (
    state.settings?.browserOpenInRightSplit === false ||
    options?.targetGroupId ||
    options?.split ||
    options?.validateLinkPlacement ||
    options?.docLocation
  ) {
    return options
  }
  const placement = resolveHttpLinkBrowserPlacement(
    { ...state, activeGroupIdByWorktree: { [worktreeId]: sourceGroupId } },
    worktreeId
  )
  return placement ? { ...options, ...placement, showInGroup: true } : options
}
