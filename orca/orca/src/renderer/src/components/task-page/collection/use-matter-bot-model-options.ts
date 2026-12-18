import { useMemo } from 'react'
import { agentLaunchSetupState } from '@/components/agent/agent-launch-setup-state'
import { useAgentLaunchPickerInventory } from '@/components/agent/use-agent-launch-picker-inventory'
import { useBotAgentMenu } from '@/components/bots/use-bot-agent-choices'
import { keptSetupCatalog } from '../../../../../shared/agent-launch/picker/agent-launch-kept-setup-catalog'
import type {
  AgentPickerDraft,
  AgentPickerEntry
} from '../../../../../shared/agent-launch/picker/agent-launch-picker'
import type { Bot } from '../../../../../shared/bot-types'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { matterModelMenu } from './matter-model-menu'

export type MatterModelTarget = Pick<Bot, 'agent' | 'hostId' | 'launch'> & {
  workspaceId?: string
  folderWorkspaceId?: string
}

export type MatterBotModelChoice = {
  id: string
  label: string
}

export type MatterBotEffortChoice = {
  value: string
  label: string
}

export type MatterBotModelOptions = {
  models: MatterBotModelChoice[]
  defaultModelId?: string
  defaultModelLabel?: string
  effortOptionKey?: string
  effortChoices: MatterBotEffortChoice[]
  defaultEffortValue?: string
  defaultEffortLabel?: string
  loading: boolean
}

export function useMatterBotModelOptions(
  bot: MatterModelTarget | null,
  open: boolean,
  selectedModelId: string | undefined,
  selectedEffortValue: string | undefined
): MatterBotModelOptions {
  const menu = useBotAgentMenu(bot?.hostId ?? 'local', open && Boolean(bot), bot?.agent)
  const modelMenu = useMemo(() => matterModelMenu(menu.model, bot?.agent), [menu.model, bot?.agent])
  const worktreeId =
    bot?.workspaceId ??
    (bot?.folderWorkspaceId ? folderWorkspaceKey(bot.folderWorkspaceId) : undefined)
  const observed = useAgentLaunchPickerInventory(
    worktreeId,
    modelMenu,
    open && Boolean(bot),
    bot?.agent
  )

  return useMemo(() => {
    if (!bot) {
      return { models: [], effortChoices: [], loading: false }
    }
    const rawEntry = observed.find((entry) => entry.agent === bot.agent)
    if (!rawEntry) {
      return { models: [], effortChoices: [], loading: open }
    }
    const projected: AgentPickerEntry = {
      ...rawEntry,
      catalog: keptSetupCatalog(rawEntry.agent, rawEntry.catalog),
      surfaces: ['chat'],
      defaultSurface: 'chat',
      arguments: '',
      keptSetup: {}
    }
    const launch = bot.launch ?? rawEntry.structured
    const baseOptions = { ...launch.options }
    const effectiveModel = selectedModelId ?? launch.model
    const probeDraft: AgentPickerDraft = {
      agent: rawEntry.agent,
      surface: 'chat',
      choices: {
        ...(effectiveModel ? { model: effectiveModel } : {}),
        options: baseOptions
      }
    }
    const initialSetup = agentLaunchSetupState(projected, probeDraft)
    const initialThought = initialSetup.optionRows.find(
      (row) => row.category === 'thought_level' && row.kind.type === 'select'
    )
    const effortOptionKey = initialThought?.id
    const finalOptions =
      effortOptionKey && selectedEffortValue
        ? { ...baseOptions, [effortOptionKey]: selectedEffortValue }
        : baseOptions
    const finalSetup =
      effortOptionKey && selectedEffortValue
        ? agentLaunchSetupState(projected, {
            ...probeDraft,
            choices: { ...probeDraft.choices, options: finalOptions }
          })
        : initialSetup

    const models = finalSetup.models
      .filter((model) => !model.hidden || model.id === effectiveModel || model.id === launch.model)
      .map((model) => ({ id: model.id, label: model.label }))
    const defaultModelId = launch.model ?? finalSetup.currentModel
    const defaultModelLabel =
      models.find((model) => model.id === defaultModelId)?.label ?? defaultModelId

    const thoughtRow = finalSetup.optionRows.find(
      (row) => row.category === 'thought_level' && row.kind.type === 'select'
    )
    const thoughtKind = thoughtRow?.kind.type === 'select' ? thoughtRow.kind : undefined
    const effortChoices = (thoughtKind?.choices ?? [])
      .filter((choice) => choice.value !== 'arguments')
      .map((choice) => ({ value: choice.value, label: choice.label }))
    const defaultEffortValue =
      (effortOptionKey ? launch.options?.[effortOptionKey] : undefined) ?? thoughtKind?.currentValue
    const defaultEffortLabel = effortChoices.find(
      (choice) => choice.value === defaultEffortValue
    )?.label

    return {
      models,
      defaultModelId,
      defaultModelLabel,
      effortOptionKey,
      effortChoices,
      defaultEffortValue,
      defaultEffortLabel,
      loading: Boolean(finalSetup.catalogPending || rawEntry.structuredDefaultsPending)
    }
  }, [bot, observed, open, selectedModelId, selectedEffortValue])
}
