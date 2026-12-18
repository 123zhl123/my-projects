import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { getStructuredAgentSessionStatusFeed } from '@/runtime/native-chat/status/structured-agent-session-status-feed'
import { createCoalescedPollRunner } from '@/lib/source-control/refresh/coalesced-poll-runner'
import {
  lightweightAgentOfWorkspace,
  type LightweightAgentCatalog
} from '../../../../shared/agent-session/lightweight-agents'

export const LIGHTWEIGHT_AGENT_TARGET = { kind: 'local' } as const

export function useLightweightAgentChats(enabled = true) {
  const [catalog, setCatalog] = useState<LightweightAgentCatalog | null>(null)
  const [failed, setFailed] = useState(false)
  const revision = useRef(0)
  const feed = useMemo(() => getStructuredAgentSessionStatusFeed(LIGHTWEIGHT_AGENT_TARGET), [])
  const refresh = useCallback(async () => {
    const request = ++revision.current
    try {
      const next = await callRuntimeRpc<LightweightAgentCatalog>(
        LIGHTWEIGHT_AGENT_TARGET,
        'lightweightAgents.list',
        {}
      )
      if (request === revision.current) {
        setCatalog(next)
        setFailed(false)
      }
    } catch {
      if (request === revision.current) {
        setFailed(true)
      }
    }
  }, [])
  useEffect(() => {
    if (!enabled) {
      return
    }
    const reader = createCoalescedPollRunner(refresh, { minIntervalMs: 300 })
    reader.run()
    const deactivate = feed.activate()
    const unsubscribe = feed.subscribe((changed) => {
      const sessions = feed.getSnapshot()
      if (
        changed &&
        ![...changed].some((id) => lightweightAgentOfWorkspace(sessions.get(id)?.workspaceId ?? ''))
      ) {
        return
      }
      reader.run({ changeSignal: true })
    })
    return () => {
      reader.dispose()
      unsubscribe()
      deactivate()
    }
  }, [enabled, feed, refresh])
  return { catalog, failed, refresh, feed }
}
