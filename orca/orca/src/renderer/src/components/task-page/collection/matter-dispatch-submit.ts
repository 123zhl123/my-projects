import type { Bot } from '../../../../../shared/bot-types'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import type { BotChatTreeChat } from '../../../../../shared/bots/bot-chat-tree'
import type {
  LightweightAgent,
  LightweightAgentChat
} from '../../../../../shared/agent-session/lightweight-agents'
import type { MatterLinkedSession } from '../../../../../shared/work-items/matter-collection-types'
import { botGroupRoomLabel } from '@/lib/bot-group-room-label'
import { dispatchMatterToAgent } from './matter-lightweight-agent-dispatch'
import { dispatchMatterToBot, dispatchMatterToGroup } from './matter-agent-dispatch'
import {
  DISPATCH_DEFAULT_VALUE,
  DISPATCH_GROUP_MAIN_ROOM,
  type DispatchTargetKind,
  type DispatchSessionMode
} from './MatterSendTargetFields'
import type { MatterBotModelOptions } from './use-matter-bot-model-options'

export async function runMatterDispatch(
  operation: () => Promise<void>,
  setSubmitting: (submitting: boolean) => void,
  setError: (error: string) => void
): Promise<void> {
  setSubmitting(true)
  setError('')
  try {
    await operation()
  } catch (failure) {
    setError(failure instanceof Error ? failure.message : '发送失败')
  } finally {
    setSubmitting(false)
  }
}

export async function submitMatterDispatch({
  targetKind,
  agent,
  existingAgentChat,
  selectedBot,
  selectedGroup,
  sessionMode,
  activeExistingBotChat,
  existingGroupRoomId,
  effectiveModelOverride,
  validEffortSelection,
  modelOptions,
  activeMentionBotName,
  composed,
  fallbackTitle
}: {
  targetKind: DispatchTargetKind
  agent: LightweightAgent
  existingAgentChat: LightweightAgentChat | null
  selectedBot: Bot | null
  selectedGroup: BotGroup | null
  sessionMode: DispatchSessionMode
  activeExistingBotChat: BotChatTreeChat | null
  existingGroupRoomId: string
  effectiveModelOverride?: string
  validEffortSelection: string
  modelOptions: MatterBotModelOptions
  activeMentionBotName?: string
  composed: { text: string }
  fallbackTitle: string
}): Promise<MatterLinkedSession> {
  if (targetKind === 'agent') {
    const pickedEffort =
      validEffortSelection !== DISPATCH_DEFAULT_VALUE
        ? modelOptions.effortChoices.find((choice) => choice.value === validEffortSelection)
        : undefined
    return dispatchMatterToAgent({
      agent: agent,
      sessionMode,
      existingChat: sessionMode === 'existing' ? (existingAgentChat ?? undefined) : undefined,
      modelId: effectiveModelOverride,
      modelLabel: effectiveModelOverride
        ? (modelOptions.models.find((choice) => choice.id === effectiveModelOverride)?.label ??
          effectiveModelOverride)
        : sessionMode === 'new'
          ? modelOptions.defaultModelLabel
          : undefined,
      effortOptionKey: modelOptions.effortOptionKey,
      effortValue: pickedEffort?.value,
      effortLabel:
        pickedEffort?.label ??
        (sessionMode === 'new' ? modelOptions.defaultEffortLabel : undefined),
      text: composed.text,
      fallbackTitle: fallbackTitle
    })
  } else if (targetKind === 'bot' && selectedBot) {
    const pickedModel = effectiveModelOverride
      ? modelOptions.models.find((choice) => choice.id === effectiveModelOverride)
      : undefined
    const pickedEffort =
      validEffortSelection !== DISPATCH_DEFAULT_VALUE
        ? modelOptions.effortChoices.find((choice) => choice.value === validEffortSelection)
        : undefined
    return dispatchMatterToBot({
      bot: selectedBot,
      sessionMode,
      existingChat: sessionMode === 'existing' ? (activeExistingBotChat ?? undefined) : undefined,
      modelId: effectiveModelOverride,
      modelLabel: pickedModel?.label ?? modelOptions.defaultModelLabel,
      effortOptionKey: modelOptions.effortOptionKey,
      effortValue: pickedEffort?.value,
      effortLabel: pickedEffort?.label ?? modelOptions.defaultEffortLabel,
      text: composed.text,
      fallbackTitle: fallbackTitle
    })
  } else if (targetKind === 'group' && selectedGroup) {
    const threadId =
      sessionMode === 'existing' && existingGroupRoomId !== DISPATCH_GROUP_MAIN_ROOM
        ? existingGroupRoomId
        : undefined
    return dispatchMatterToGroup({
      group: selectedGroup,
      sessionMode,
      threadId,
      existingThreadTitle: threadId ? botGroupRoomLabel(selectedGroup, threadId) : undefined,
      mentionBotName: activeMentionBotName,
      text: composed.text,
      fallbackTitle: fallbackTitle
    })
  }
  throw new Error('请先选择要发送的 Agent、Bot 或群聊')
}
