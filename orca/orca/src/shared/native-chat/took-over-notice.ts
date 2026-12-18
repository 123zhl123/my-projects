// Orca's turn handing an agent a workspace: the chat draws it as a divider naming the workspace, and the
// owner's goal (if any) as their own words, never as the turn's text, which is the agent's context.
import type { AgentJournalItemBody } from '../agent-session/journal/agent-session-journal-types'
import type { NativeChatBlock } from './native-chat-types'

/** What the divider and the goal show. `home` marks the agent's first chat; the renderer no longer reads
 *  it, but hosts still write it for older peers. Host-written beside the `took-over` origin. */
export type TookOverNotice = { workspace: string; goal?: string; home?: true }

/** How the turn's text starts and where the owner's words begin in it, so status can name it. */
export const TOOK_OVER_TURN_PREFIX = '[工作台：用户刚移交给你的工作区 '
export const TOOK_OVER_GOAL_HEADING = '用户原话：\n\n'

export function readTookOverNotice(value: unknown): TookOverNotice | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const fields: Record<string, unknown> = { ...value }
  if (typeof fields.workspace !== 'string' || !fields.workspace) {
    return null
  }
  return {
    workspace: fields.workspace,
    ...(typeof fields.goal === 'string' && fields.goal ? { goal: fields.goal } : {}),
    ...(fields.home === true ? { home: true as const } : {})
  }
}

/** The divider's words, and a status line's when no goal came with it. */
export function tookOverLabel(workspace: string): string {
  return `已接管 ${workspace}`
}

type MessageBody = Extract<AgentJournalItemBody, { kind: 'message' }>

/** A chat list's prompt for the turn: the owner's goal, else the divider's words; null for any other. */
export function tookOverPrompt(body: MessageBody): string | null {
  if (body.origin !== 'took-over') {
    return null
  }
  const notice = readTookOverNotice(body.tookOver)
  return notice ? (notice.goal ?? tookOverLabel(notice.workspace)) : ''
}

/** The turn's words as the chat shows them: the owner's goal; null when it has none to show. */
export function tookOverGoalBlocks(body: AgentJournalItemBody): NativeChatBlock[] | null {
  const goal =
    body.kind === 'message' && body.origin === 'took-over'
      ? readTookOverNotice(body.tookOver)?.goal
      : undefined
  return goal ? [{ type: 'text', text: goal }] : null
}

/** Status for the turn, which a hook reports as the agent's prompt: the owner's goal, else the
 *  divider's words; null for any other prompt. */
export function tookOverStatusLabel(prompt: string): string | null {
  const text = prompt.trim()
  const prefix = [
    TOOK_OVER_TURN_PREFIX,
    '[Orca: your owner just handed you the workspace ',
    '[Orca: your owner just handed you the workspace '
  ].find((value) => text.startsWith(value))
  if (prefix === undefined) {
    return null
  }
  const heading = [TOOK_OVER_GOAL_HEADING, "Your owner's words:\n\n"].find((value) =>
    text.includes(value)
  )
  if (heading !== undefined) {
    return text.slice(text.indexOf(heading) + heading.length)
  }
  const end = [' (id:', '（id:']
    .map((value) => text.indexOf(value, prefix.length))
    .filter((value) => value !== -1)
    .sort((a, b) => a - b)[0]
  return tookOverLabel(text.slice(prefix.length, end))
}
