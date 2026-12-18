// Mode A direct composer transport for a group member's own session: routes text and image
// attachments to `bots.groups.memberSession.send` without writing to the shared group room.
import { useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { structuredSessionSelectionController } from '@/lib/agent-session/options/structured-agent-session-selection-controller'
import { botTarget, callBotRpc } from '@/lib/bot-hosts'
import { runtimeTargetEnvironmentId } from '@/runtime/rpc/targets/runtime-client-target'
import type { AgentType } from '../../../../shared/agent-status/contracts/agent-status-types'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import type { BotGroupMemberView } from '../../../../shared/bots/bot-group-member-view'
import { createNonSecureContextUuid as createBrowserUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import type { NativeChatStructuredComposerTransport } from '../native-chat/composer/submit/native-chat-structured-composer-transport'
import { botErrorText } from './bot-presentation'

export function useBotGroupMemberComposerTransport({
  group,
  view,
  bot,
  agent,
  canChat,
  optionsSurface,
  optionSnapshot,
  capturePresentation,
  onSubmitted,
  captureAdmittedReveal,
  onError
}: {
  group: BotGroup
  view: BotGroupMemberView
  bot: Bot | undefined
  agent: AgentType
  canChat: boolean
  optionsSurface: NativeChatStructuredComposerTransport['optionsSurface']
  optionSnapshot: NativeChatStructuredComposerTransport['optionSnapshot']
  capturePresentation: NativeChatStructuredComposerTransport['capturePresentation']
  onSubmitted: () => void
  captureAdmittedReveal: () => () => void
  onError: (error: string | null) => void
}): NativeChatStructuredComposerTransport {
  const t = useTranslate()
  const [sending, setSending] = useState(false)
  const target = botTarget(group)
  const runtimeEnvironmentId = runtimeTargetEnvironmentId(target)

  return {
    runtime: runtimeEnvironmentId ? 'remote' : 'local',
    sessionId: view.sessionId,
    runtimeEnvironmentId,
    capturePresentation,
    acceptsImages: canChat && runtimeEnvironmentId === null,
    worktreeId: bot ? folderWorkspaceKey(bot.folderWorkspaceId) : undefined,
    optionsSurface,
    optionSnapshot,
    sendOut: sending,
    sendFollowUp: { action: 'queue', offersChoice: false },
    onSubmitted,
    captureAdmittedReveal,
    send: async (text, attachments) => {
      if (!canChat || sending) {
        return false
      }
      setSending(true)
      try {
        await structuredSessionSelectionController(target, view.sessionId, agent).drain()
        await callBotRpc<{ ok: true; operationId: string; sessionId: string }>(
          group,
          'bots.groups.memberSession.send',
          {
            groupId: group.id,
            ...(view.threadId ? { threadId: view.threadId } : {}),
            botId: view.botId,
            sessionId: view.sessionId,
            messageId: createBrowserUuid(),
            text,
            ...(attachments.length > 0 ? { images: attachments.map(({ path }) => path) } : {})
          }
        )
        onError(null)
        return true
      } catch (error) {
        throw new Error(botErrorText(error))
      } finally {
        setSending(false)
      }
    },
    dispatchCommand: async (text) =>
      text.startsWith('/')
        ? {
            handled: true,
            accepted: false,
            error: t(
              'bots.groups.memberView.commandsUnsupported',
              '群内私聊暂不支持斜杠命令，请直接发送文本或图片消息。'
            )
          }
        : { handled: false, accepted: false, error: null },
    onError
  }
}
