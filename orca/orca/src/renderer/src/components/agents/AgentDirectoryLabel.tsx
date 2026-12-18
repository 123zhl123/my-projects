import type { LightweightAgentChat } from '../../../../shared/agent-session/lightweight-agents'
import type { StructuredAgentSessionStatusFeedOwner } from '@/runtime/native-chat/status/structured-agent-session-status-feed'
import { useAgentChatActivity } from './use-agent-chat-activity'
import { AgentChatStatus } from './AgentChatStatus'

export function AgentDirectoryLabel({
  name,
  folded,
  chats,
  feed
}: {
  name: string
  folded: boolean
  chats: readonly LightweightAgentChat[]
  feed: StructuredAgentSessionStatusFeedOwner
}): React.JSX.Element {
  const activity = useAgentChatActivity(chats, feed)
  return (
    <span
      className="flex min-w-0 items-center gap-2"
      data-agent-directory-unread={activity.unread ? 'true' : undefined}
    >
      <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
      {folded ? <AgentChatStatus status={activity.status} /> : null}
    </span>
  )
}
