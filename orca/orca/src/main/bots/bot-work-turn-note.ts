// The line a turn from a conversation with live work carries: which worker to send follow-ups to.
import {
  sessionWorkerIsRunning,
  type OrchestrationSessionWorkerState
} from '../../shared/orchestration-session-workers'
import { BOT_ORCA_CLI } from './bot-preamble'
import type { BotWorkCheck } from './bot-work-types'

const STATE_WORDS: Record<OrchestrationSessionWorkerState, string> = {
  working: '仍在工作',
  completed: '已完成',
  failed: '已结束但失败',
  stopped: '已停止运行',
  unverifiable: '已失联'
}

/** One line, at most 120 characters; nothing in it reads as Orca's own brackets, quotes or code. */
export function cleanBotWorkText(text: string): string {
  return text
    .replace(/[[\]`"\s]+/g, ' ')
    .trim()
    .slice(0, 120)
}

export function botWorkTurnNote({ row, worker, workspace }: BotWorkCheck): string {
  const send = (dispatchId: string) =>
    `\`${BOT_ORCA_CLI} orchestration send --to dispatch:${dispatchId}\``
  if (!worker) {
    return `[工作台：本会话的代码工作由 worker dispatch:${row.dispatchId} 负责，暂时无法读取其状态。用 ${send(row.dispatchId)} 把该工作的后续请求交给它；无关的新请求可以启动新 worker。]`
  }
  const where = workspace ? `，工作区 ${cleanBotWorkText(workspace.name)}` : ''
  const on = worker.hostName ? `，主机 ${cleanBotWorkText(worker.hostName)}` : ''
  const who = `worker "${cleanBotWorkText(worker.title)}"${worker.agent ? ` (${worker.agent})` : ''}${where}${on}, ${worker.idle ? '空闲' : STATE_WORDS[worker.state]}`
  if (worker.host !== 'local' && !sessionWorkerIsRunning(worker)) {
    // A paired server refuses `send` to a finished worker.
    const worktree = worker.worktreeId ? ` --worktree id:${worker.worktreeId}` : ''
    return `[工作台：本会话的代码工作由 ${who} 负责。其服务器不再接受后续请求，请在原工作区启动新 worker：\`${BOT_ORCA_CLI} orchestration worker-start --on "${cleanBotWorkText(worker.hostName ?? worker.host)}"${worktree} --spec "..."\`。]`
  }
  return `[工作台：本会话的代码工作由 ${who} 负责。用 ${send(worker.dispatchId)} 把该工作的后续请求交给它；无关的新请求可以启动新 worker。]`
}
