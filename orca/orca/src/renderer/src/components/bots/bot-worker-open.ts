import { openOrchestrationWorker, revealWorkerPane } from '@/lib/open-orchestration-worker'
import type { Bot } from '../../../../shared/bot-types'
import type { BotWorkerRow } from '../../../../shared/bots/bot-activity-model'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { openBotWorkerInBotView } from './bot-worker-navigation'

/** What a click on a bot's worker row opens, wherever the row is listed; null when nothing can.
 *  `target` is the host that runs the bot, where its workers' Dispatches live. */
export function botWorkerRowOpener(
  row: BotWorkerRow,
  target: RuntimeClientTarget,
  bot?: Bot
): (() => void) | null {
  const { worker, workspaceId } = row
  // A handed agent has no Dispatch to reopen; reveal its pane where it runs.
  if (!worker && !row.dispatchId) {
    return workspaceId ? () => revealWorkerPane(workspaceId, row.paneKey, row.hostId) : null
  }
  const dispatchId = worker?.dispatchId ?? row.dispatchId
  return () => {
    if (bot && dispatchId && openBotWorkerInBotView(bot, dispatchId)) {
      return
    }
    openOrchestrationWorker(
      worker ?? { ...row, worktreeId: workspaceId, chatSessionId: null },
      target
    )
  }
}
