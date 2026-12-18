import { useCallback, useSyncExternalStore } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store'
import type { LightweightAgentChat } from '../../../../shared/agent-session/lightweight-agents'
import { structuredAgentSessionStatusPaneKey } from '../../../../shared/agent-session/view/structured-agent-session-tab'
import type { StructuredAgentSessionStatusFeedOwner } from '@/runtime/native-chat/status/structured-agent-session-status-feed'
import {
  agentChatActivity,
  aggregateAgentChatActivity,
  type AgentChatActivity
} from './agent-chat-activity'

export function useAgentChatActivity(
  chats: readonly LightweightAgentChat[],
  feed: StructuredAgentSessionStatusFeedOwner
): AgentChatActivity {
  const acknowledgements = useAppStore(
    useShallow((state) =>
      chats.map(
        (chat) =>
          state.acknowledgedAgentsByPaneKey[structuredAgentSessionStatusPaneKey(chat.sessionId)] ??
          0
      )
    )
  )
  const read = useCallback(
    () =>
      aggregateAgentChatActivity(
        chats.map((chat, index) =>
          agentChatActivity(feed.getSnapshot().get(chat.sessionId), acknowledgements[index] ?? 0)
        )
      ),
    [chats, feed, acknowledgements]
  )
  const status = useSyncExternalStore(feed.subscribe, () => read().status)
  const unread = useSyncExternalStore(feed.subscribe, () => read().unread)
  return { status, unread }
}
