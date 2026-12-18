import { isAgentTurnUnacknowledged } from '@/attention/agent-attention-acknowledgement'
import type { AgentSessionStatusSummary } from '../../../../shared/agent-session/agent-session-wire'

export type AgentChatActivity = {
  status: 'working' | 'attention' | 'done' | null
  unread: boolean
}

type ChatStatus = Pick<AgentSessionStatusSummary, 'status' | 'statusStartedAt' | 'awaitsAnswer'>

export function agentChatActivity(
  summary: ChatStatus | null | undefined,
  acknowledgedAt: number
): AgentChatActivity {
  const unread =
    summary?.status === 'idle' && isAgentTurnUnacknowledged(acknowledgedAt, summary.statusStartedAt)
  const status = !summary?.status
    ? null
    : summary.status === 'attention' || summary.awaitsAnswer
      ? 'attention'
      : summary.status === 'working'
        ? 'working'
        : unread
          ? 'done'
          : null
  return { status, unread }
}

export function aggregateAgentChatActivity(chats: readonly AgentChatActivity[]): AgentChatActivity {
  return {
    status:
      (['attention', 'working', 'done'] as const).find((status) =>
        chats.some((chat) => chat.status === status)
      ) ?? null,
    unread: chats.some((chat) => chat.unread)
  }
}
