import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import { startBotSession } from '@/lib/bot-catalog'
import { openBotGroupRoom, startBotGroupThread } from '@/lib/bot-group-catalog'
import { activateAiVaultStructuredSession } from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { openBotChat } from '@/components/bots/BotChatTreeGroup'
import { botChatTreeWorkerOpen } from '@/components/bots/BotChatTreeWorkerRow'
import { botChatViewKey, setBotChatViewMode } from '@/components/bots/bot-chat-view-mode'
import { botErrorMessage } from '@/components/bots/bot-presentation'
import { LIGHTWEIGHT_AGENT_TARGET } from '@/components/agents/use-lightweight-agent-chats'
import type { LightweightAgentChat } from '../../../../shared/agent-session/lightweight-agents'
import { getLineageGroupKey } from '../../../../shared/sidebar-list/sections/group-keys'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import type {
  SessionHubCreateTarget,
  SessionHubExistingSession,
  SessionHubWorkerItem
} from './session-hub-model'

export type SessionHubActions = {
  busyItemId: string | null
  handleCreateSession: (target: SessionHubCreateTarget) => Promise<void>
  handleOpenExistingSession: (session: SessionHubExistingSession) => Promise<void>
  handleOpenWorkerSession: (item: SessionHubWorkerItem) => void
}

export function useSessionHubActions(input: {
  closeModal: () => void
  refreshAgentCatalog: () => Promise<void>
}): SessionHubActions {
  const { closeModal, refreshAgentCatalog } = input
  const t = useTranslate()
  const [busyItemId, setBusyItemId] = useState<string | null>(null)

  const handleCreateSession = useCallback(
    async (target: SessionHubCreateTarget) => {
      if (target.disabled || busyItemId !== null) {
        return
      }
      setBusyItemId(target.id)
      try {
        if (target.kind === 'bot') {
          const workspaceId = folderWorkspaceKey(target.bot.folderWorkspaceId)
          const groupKey = getLineageGroupKey(workspaceId)
          const store = useAppStore.getState()
          if (store.collapsedGroups.has(groupKey)) {
            store.toggleCollapsedGroup(groupKey)
          }
          const sessionId = await startBotSession(target.bot, { agent: target.bot.agent })
          await activateAiVaultStructuredSession({
            structuredSession: { workspaceId, sessionId }
          })
          closeModal()
          return
        }

        if (target.kind === 'agent') {
          const chat = await callRuntimeRpc<LightweightAgentChat>(
            LIGHTWEIGHT_AGENT_TARGET,
            'lightweightAgents.create',
            { agent: target.agent }
          )
          const directoryKey = `agent-directory:${target.agent}`
          const store = useAppStore.getState()
          if (store.collapsedGroups.has(directoryKey)) {
            store.toggleCollapsedGroup(directoryKey)
          }
          await refreshAgentCatalog()
          await useAppStore
            .getState()
            .fetchFolderWorkspaces({ runtimeEnvironmentId: null, throwOnError: true })
          await activateAiVaultStructuredSession({
            structuredSession: { workspaceId: chat.workspaceId, sessionId: chat.sessionId },
            agent: target.agent
          })
          closeModal()
          return
        }

        await startBotGroupThread(target.group)
        closeModal()
      } catch (error) {
        toast.error(
          target.kind === 'agent'
            ? t('agents.createFailed', 'Could not create chat: {{message}}', {
                message: error instanceof Error ? error.message : String(error)
              })
            : botErrorMessage(error)
        )
      } finally {
        setBusyItemId(null)
      }
    },
    [busyItemId, closeModal, refreshAgentCatalog, t]
  )

  const handleOpenExistingSession = useCallback(
    async (session: SessionHubExistingSession) => {
      if (busyItemId !== null) {
        return
      }
      if (session.kind === 'bot') {
        const viewChatIds = new Set<string>([session.chat.chatId])
        if (session.chat.liveSessionId) {
          viewChatIds.add(session.chat.liveSessionId)
        }
        if (session.chat.origin === 'home' && session.bot.chatSessionId) {
          viewChatIds.add(session.bot.chatSessionId)
        }
        for (const viewChatId of viewChatIds) {
          setBotChatViewMode(botChatViewKey(session.bot.hostId, session.bot.id, viewChatId), {
            kind: 'chat'
          })
        }
        openBotChat(session.bot, session.chat)
        closeModal()
        return
      }

      if (session.kind === 'agent') {
        closeModal()
        await activateAiVaultStructuredSession({
          structuredSession: {
            workspaceId: session.chat.workspaceId,
            sessionId: session.chat.sessionId
          },
          agent: session.chat.agent
        })
        return
      }

      setBusyItemId(session.id)
      try {
        await openBotGroupRoom(
          session.group,
          session.roomId,
          session.roomId === session.group.id ? session.group.name : session.roomLabel
        )
        closeModal()
      } catch (error) {
        toast.error(botErrorMessage(error))
      } finally {
        setBusyItemId(null)
      }
    },
    [busyItemId, closeModal]
  )

  const handleOpenWorkerSession = useCallback(
    (item: SessionHubWorkerItem) => {
      if (busyItemId !== null) {
        return
      }
      const open = botChatTreeWorkerOpen(item.bot, item.worker, item.hostChatId)
      if (!open) {
        toast.error(t('sessionHub.workerUnavailable', 'This worker has no openable session.'))
        return
      }
      open()
      closeModal()
    },
    [busyItemId, closeModal, t]
  )

  return {
    busyItemId,
    handleCreateSession,
    handleOpenExistingSession,
    handleOpenWorkerSession
  }
}
