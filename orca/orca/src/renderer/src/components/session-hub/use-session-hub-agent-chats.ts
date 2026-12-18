import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { getStructuredAgentSessionStatusFeed } from '@/runtime/native-chat/status/structured-agent-session-status-feed'
import { useHostStructuredAgentAvailability } from '@/runtime/native-chat/agent-catalogs/use-host-structured-agent-availability'
import { createCoalescedPollRunner } from '@/lib/source-control/refresh/coalesced-poll-runner'
import { LIGHTWEIGHT_AGENT_TARGET } from '@/components/agents/use-lightweight-agent-chats'
import {
  lightweightAgentOfWorkspace,
  type LightweightAgentCatalog,
  type LightweightAgentChat
} from '../../../../shared/agent-session/lightweight-agents'
import { structuredAgentSessionStatusPaneKey } from '../../../../shared/agent-session/view/structured-agent-session-tab'

const NO_AGENT_CHATS: readonly LightweightAgentChat[] = []

export function useSessionHubAgentChats(open: boolean) {
  const [agentCatalog, setAgentCatalog] = useState<LightweightAgentCatalog | null>(null)
  const revisionRef = useRef(0)
  const agentFeed = useMemo(() => getStructuredAgentSessionStatusFeed(LIGHTWEIGHT_AGENT_TARGET), [])

  const refreshAgentCatalog = useCallback(async () => {
    const req = ++revisionRef.current
    try {
      const next = await callRuntimeRpc<LightweightAgentCatalog>(
        LIGHTWEIGHT_AGENT_TARGET,
        'lightweightAgents.list',
        {}
      )
      if (req === revisionRef.current) {
        setAgentCatalog(next)
      }
    } catch {
      // Keep the last known list when local agent listing transiently fails.
    }
  }, [])

  useEffect(() => {
    if (!open) {
      return
    }
    const runner = createCoalescedPollRunner(refreshAgentCatalog, { minIntervalMs: 300 })
    runner.run()
    const deactivate = agentFeed.activate()
    const unsubscribe = agentFeed.subscribe((changed) => {
      const sessions = agentFeed.getSnapshot()
      if (
        changed &&
        ![...changed].some((id) => lightweightAgentOfWorkspace(sessions.get(id)?.workspaceId ?? ''))
      ) {
        return
      }
      runner.run({ changeSignal: true })
    })
    return () => {
      runner.dispose()
      unsubscribe()
      deactivate()
    }
  }, [open, agentFeed, refreshAgentCatalog])

  const availabilityOwner = useMemo(
    () => ({
      executionHostId: 'local' as const,
      runtimeId: null,
      pairingRevision: undefined,
      contact: 'local' as const,
      hold: open
    }),
    [open]
  )
  const agentAvailability = useHostStructuredAgentAvailability(availabilityOwner)
  const agentChats = agentCatalog?.chats ?? NO_AGENT_CHATS
  const agentPaneKeys = useMemo(
    () => agentChats.map((chat) => structuredAgentSessionStatusPaneKey(chat.sessionId)),
    [agentChats]
  )
  const agentAcks = useAppStore(
    useShallow((state) => agentPaneKeys.map((key) => state.acknowledgedAgentsByPaneKey[key] ?? 0))
  )
  const agentStatusBySessionId = useSyncExternalStore(
    agentFeed.subscribe,
    agentFeed.getSnapshot,
    agentFeed.getSnapshot
  )

  return {
    agentChats,
    agentStatusBySessionId,
    agentAcks,
    agentAvailability,
    refreshAgentCatalog
  }
}
