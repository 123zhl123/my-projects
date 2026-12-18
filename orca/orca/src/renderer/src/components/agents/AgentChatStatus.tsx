import StatusIndicator from '@/components/sidebar/workspace-card/surface/StatusIndicator'
import type { AgentChatActivity } from './agent-chat-activity'

export function AgentChatStatus({
  status
}: Pick<AgentChatActivity, 'status'>): React.JSX.Element | null {
  return status ? (
    <span data-agent-chat-status={status} className="inline-flex shrink-0 items-center">
      {status === 'attention' ? (
        <span className="size-2.5 rounded-full bg-agent-question" />
      ) : (
        <StatusIndicator status={status} showTooltip={status !== 'done'} />
      )}
    </span>
  ) : null
}
