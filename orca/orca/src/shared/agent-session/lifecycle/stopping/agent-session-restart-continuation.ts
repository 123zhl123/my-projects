// Use one explicit prompt for both providers: Claude lacks promptless resume, and the wording requires verifying the last action before repeating it.
// Send only after opt-in through Resume or resume-automatically, with a chat attribution note. Reattach without sending remains separate.

import type { AgentSessionResumeMarker } from '../resume/agent-session-resume-marker'

export const AGENT_SESSION_RESTART_CONTINUATION_MESSAGE =
  '工作台已重启，上一条回复在中途被打断。继续前先检查最近操作是否已完成，已完成就不要重复，然后继续。'

/** For interrupted children/prompts too; name no activity because providers restate it and journal-dependent wording would change retry fingerprints. */
export const AGENT_SESSION_RESTART_WORK_CONTINUATION_MESSAGE =
  '工作台已重启。沿用已有承诺与授权，继续原本未完成的用户任务。重复操作前检查已完成和仍在运行的工作，恢复必要的中断工作，只重新询问必要且尚未回答的问题，持续推进至完成或确实受阻。'

/** Derive only from the marker to keep retry fingerprints stable; legacy working-lead markers retain original wording. */
export function restartContinuationMessage(
  marker: Pick<AgentSessionResumeMarker, 'activity'>
): string {
  return marker.activity
    ? AGENT_SESSION_RESTART_WORK_CONTINUATION_MESSAGE
    : AGENT_SESSION_RESTART_CONTINUATION_MESSAGE
}

/** Attribute the send in our journal, not provider params: Codex allowlists them, older servers cannot be verified, and a Codex-only field would break provider parity. */
export const AGENT_SESSION_RESTART_CONTINUATION_NOTE =
  '重启后工作台已要求此智能体继续，没有重新发送你的提示词。'

/** Record what prevented continuation and the next step; the user's next message continues manually. */
export const AGENT_SESSION_RESTART_CONTINUATION_REFUSED_NOTE =
  '重启后工作台无法继续此会话，发送消息即可手动继续。'
export const AGENT_SESSION_RESTART_CONTINUATION_UNCONFIRMED_NOTE =
  '重启后工作台已要求此智能体继续，但无法确认是否成功。再次发送消息前先查看最新回复。'

/** For unreachable chats, the restart list names the repair; advising a send would repeat the refusal. */
export const AGENT_SESSION_RESTART_NOT_CONNECTED_NOTE =
  '重启后工作台无法重新连接此会话，因此没有要求智能体继续。'
