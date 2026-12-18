import { openDesktopStructuredSession } from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import { toast } from 'sonner'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { useAppStore } from '@/store'
import {
  LIGHTWEIGHT_AGENT_NAMES,
  type LightweightAgent,
  type LightweightAgentCatalog,
  type LightweightAgentChat
} from '../../../../../shared/agent-session/lightweight-agents'
import { createNonSecureContextUuid as createBrowserUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import type { MatterLinkedSession } from '../../../../../shared/work-items/matter-collection-types'
import {
  assertMatterMessageSize,
  sendMatterToStructuredSession,
  type MatterSessionOptions
} from './matter-session-send'

export async function dispatchMatterToAgent(
  input: MatterSessionOptions & {
    agent: LightweightAgent
    sessionMode: 'new' | 'existing'
    existingChat?: LightweightAgentChat
    modelLabel?: string
    effortLabel?: string
    text: string
    fallbackTitle: string
  }
): Promise<MatterLinkedSession> {
  assertMatterMessageSize(input.text)
  const target = { kind: 'local' } as const
  let chat: LightweightAgentChat
  if (input.sessionMode === 'new') {
    chat = await callRuntimeRpc<LightweightAgentChat>(target, 'lightweightAgents.create', {
      agent: input.agent
    })
  } else {
    const selected = input.existingChat
    if (!selected) {
      throw new Error('请选择要发送到的已有会话')
    }
    const catalog = await callRuntimeRpc<LightweightAgentCatalog>(
      target,
      'lightweightAgents.list',
      {}
    )
    const existing = catalog.chats.find(
      (entry) =>
        entry.sessionId === selected.sessionId &&
        entry.agent === input.agent &&
        entry.workspaceId === selected.workspaceId
    )
    if (!existing) {
      throw new Error('该 Agent 会话已不可用，请重新选择或新建会话')
    }
    chat = existing
  }
  await sendMatterToStructuredSession({ ...input, target, sessionId: chat.sessionId })
  return {
    id: createBrowserUuid(),
    targetKind: 'agent',
    hostId: 'local',
    targetId: input.agent,
    agent: input.agent,
    workspaceId: chat.workspaceId,
    targetName: LIGHTWEIGHT_AGENT_NAMES[input.agent],
    sessionId: chat.sessionId,
    sessionTitle:
      input.sessionMode === 'new' ? input.fallbackTitle.trim() || chat.title : chat.title,
    ...(input.modelLabel ? { model: input.modelLabel } : {}),
    ...(input.effortLabel ? { reasoningEffort: input.effortLabel } : {}),
    createdAt: Date.now()
  }
}

export async function openMatterAgentSession(
  link: Extract<MatterLinkedSession, { targetKind: 'agent' }>
): Promise<boolean> {
  try {
    await useAppStore
      .getState()
      .fetchFolderWorkspaces({ runtimeEnvironmentId: null, throwOnError: true })
    const result = await openDesktopStructuredSession(
      {
        kind: 'history',
        structuredSession: { workspaceId: link.workspaceId, sessionId: link.sessionId },
        agent: link.agent
      },
      {
        target: { kind: 'local' },
        retry: 'open',
        onBeforePresent: (opened) => {
          if (opened.kind === 'opened') {
            useAppStore.getState().closeTaskPage()
          }
        }
      }
    )
    return result.kind === 'opened'
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '无法打开关联的 Agent 会话')
    return false
  }
}
