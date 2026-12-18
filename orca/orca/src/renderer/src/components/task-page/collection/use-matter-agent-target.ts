import { useMemo, useState } from 'react'
import { useLightweightAgentChats } from '@/components/agents/use-lightweight-agent-chats'
import {
  LIGHTWEIGHT_AGENTS,
  type LightweightAgent
} from '../../../../../shared/agent-session/lightweight-agents'
import type { MatterModelTarget } from './use-matter-bot-model-options'

export function useMatterAgentTarget(sessionMode: 'new' | 'existing', enabled: boolean) {
  const { catalog, failed, refresh } = useLightweightAgentChats(
    enabled && sessionMode === 'existing'
  )
  const [agent, setAgent] = useState<LightweightAgent>(LIGHTWEIGHT_AGENTS[0])
  const [chatId, setChatId] = useState('')
  const chats = useMemo(
    () => catalog?.chats.filter((chat) => chat.agent === agent) ?? [],
    [catalog, agent]
  )
  const activeChat = chats.find((chat) => chat.sessionId === chatId) ?? chats[0] ?? null
  const modelTarget = useMemo<MatterModelTarget>(
    () => ({
      agent,
      hostId: 'local',
      workspaceId: sessionMode === 'existing' ? activeChat?.workspaceId : undefined
    }),
    [agent, activeChat?.workspaceId, sessionMode]
  )
  return {
    agent,
    setAgent,
    chats,
    activeChat,
    setChatId,
    modelTarget,
    failed,
    refresh,
    loading: !catalog && !failed
  }
}

export type MatterAgentTarget = ReturnType<typeof useMatterAgentTarget>
