import { MatterSendModelFields } from './MatterSendModelFields'
import { Bot as BotIcon, MessageSquare, Users } from 'lucide-react'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { cn } from '@/lib/class-names'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotChatTreeChat } from '../../../../../shared/bots/bot-chat-tree'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import type { MatterBotModelOptions } from './use-matter-bot-model-options'
import type { MatterAgentTarget } from './use-matter-agent-target'
import {
  LIGHTWEIGHT_AGENTS,
  LIGHTWEIGHT_AGENT_NAMES
} from '../../../../../shared/agent-session/lightweight-agents'

export const DISPATCH_DEFAULT_VALUE = '__default__'
export const DISPATCH_GROUP_MAIN_ROOM = '__main__'

export type DispatchTargetKind = 'bot' | 'group' | 'agent'
export type DispatchSessionMode = 'new' | 'existing'
export type GroupMemberChoice = { key: string; name: string }

export function resolveGroupMemberChoices(
  group: BotGroup | null,
  bots: readonly Bot[]
): GroupMemberChoice[] {
  if (!group) {
    return []
  }
  const local = group.members
    .map((member) => {
      const bot =
        bots.find((entry) => entry.id === member.botId && entry.hostId === group.hostId) ??
        bots.find((entry) => entry.id === member.botId)
      return bot ? { key: bot.id, name: bot.name } : null
    })
    .filter((entry): entry is GroupMemberChoice => entry !== null)
  const remote = (group.remoteMembers ?? []).map((member) => ({
    key: `remote:${member.environmentId}:${member.botId}`,
    name: member.name
  }))
  return [...local, ...remote]
}

function groupRuleHint(group: BotGroup, members: readonly GroupMemberChoice[]): string {
  if (group.replyMode.kind === 'all') {
    return '当前群规则：默认由群内所有 Bot 响应'
  }
  if (group.replyMode.kind === 'bot') {
    const replierId = group.replyMode.botId
    const replier = members.find((member) => member.key === replierId)?.name
    return replier ? `当前群规则：默认由「${replier}」响应` : '当前群规则：按指定默认 Bot 响应'
  }
  return '当前群规则：仅被 @ 提及时响应；若需立刻执行建议指定 @ 群内 Bot'
}

export function MatterSendTargetFields({
  bots,
  agentTarget,
  onAgentChange,
  groups,
  targetKind,
  selectedBot,
  selectedGroup,
  groupMembers,
  modelOptions,
  modelSelection,
  effortSelection,
  mentionBotName,
  sessionMode,
  existingBotChats,
  activeExistingBotChat,
  chatTreeLoading,
  existingGroupRoomId,
  onTargetKindChange,
  onBotChange,
  onGroupChange,
  onModelChange,
  onEffortChange,
  onMentionChange,
  onSessionModeChange,
  onExistingBotChatChange,
  onExistingGroupRoomChange
}: {
  bots: readonly Bot[]
  agentTarget: MatterAgentTarget
  onAgentChange: (agent: MatterAgentTarget['agent']) => void
  groups: readonly BotGroup[]
  targetKind: DispatchTargetKind
  selectedBot: Bot | null
  selectedGroup: BotGroup | null
  groupMembers: readonly GroupMemberChoice[]
  modelOptions: MatterBotModelOptions
  modelSelection: string
  effortSelection: string
  mentionBotName: string
  sessionMode: DispatchSessionMode
  existingBotChats: readonly BotChatTreeChat[]
  activeExistingBotChat: BotChatTreeChat | null
  chatTreeLoading: boolean
  existingGroupRoomId: string
  onTargetKindChange: (kind: DispatchTargetKind) => void
  onBotChange: (botId: string) => void
  onGroupChange: (groupId: string) => void
  onModelChange: (modelId: string) => void
  onEffortChange: (effort: string) => void
  onMentionChange: (botName: string) => void
  onSessionModeChange: (mode: DispatchSessionMode) => void
  onExistingBotChatChange: (chatId: string) => void
  onExistingGroupRoomChange: (roomId: string) => void
}): React.JSX.Element {
  return (
    <>
      <div className="space-y-2">
        <Label variant="dialog-field">发送目标</Label>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-0.5" role="group">
          {(
            [
              ['bot', '单个 Bot', BotIcon, bots.length],
              ['agent', '单 Agent', MessageSquare, LIGHTWEIGHT_AGENTS.length],
              ['group', '群聊', Users, groups.length]
            ] as const
          ).map(([kind, label, Icon, count]) => (
            <button
              key={kind}
              type="button"
              aria-pressed={targetKind === kind}
              onClick={() => onTargetKindChange(kind)}
              className={cn(
                'inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors',
                targetKind === kind
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Icon className="size-3.5" />
              <span>{label}</span>
              <span className="text-2xs tabular-nums opacity-70">{count}</span>
            </button>
          ))}
        </div>
      </div>

      {targetKind === 'agent' ? (
        <div className="space-y-3.5">
          <div className="space-y-1.5">
            <Label variant="dialog-field">选择 Agent</Label>
            <Select
              value={agentTarget.agent}
              onValueChange={(value) => {
                const agent = LIGHTWEIGHT_AGENTS.find((entry) => entry === value)
                if (agent) {
                  onAgentChange(agent)
                }
              }}
            >
              <SelectTrigger className="h-8 w-full text-[13px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LIGHTWEIGHT_AGENTS.map((agent) => (
                  <SelectItem key={agent} value={agent}>
                    {LIGHTWEIGHT_AGENT_NAMES[agent]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <p className="text-2xs text-muted-foreground">使用左侧「Agent」分组的独立会话。</p>
          <MatterSendModelFields
            modelOptions={modelOptions}
            modelSelection={modelSelection}
            effortSelection={effortSelection}
            onModelChange={onModelChange}
            onEffortChange={onEffortChange}
            defaultLabel={sessionMode === 'existing' ? '保留会话当前模型' : '跟随 Agent 默认'}
            preserveSession={sessionMode === 'existing'}
          />
        </div>
      ) : targetKind === 'bot' ? (
        selectedBot ? (
          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <Label variant="dialog-field">选择 Bot</Label>
              <Select value={selectedBot.id} onValueChange={onBotChange}>
                <SelectTrigger className="h-8 w-full text-[13px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {bots.map((bot) => (
                    <SelectItem key={`${bot.hostId}:${bot.id}`} value={bot.id}>
                      {bot.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <MatterSendModelFields
              modelOptions={modelOptions}
              modelSelection={modelSelection}
              effortSelection={effortSelection}
              onModelChange={onModelChange}
              onEffortChange={onEffortChange}
            />
          </div>
        ) : (
          <p className="rounded-lg border border-border bg-muted/35 px-3 py-2.5 text-xs text-muted-foreground">
            当前还没有可用的 Bot，请先在工作区创建一个 Bot。
          </p>
        )
      ) : selectedGroup ? (
        <div className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label variant="dialog-field">选择群聊</Label>
              <Select value={selectedGroup.id} onValueChange={onGroupChange}>
                <SelectTrigger className="h-8 w-full text-[13px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {groups.map((group) => (
                    <SelectItem key={`${group.hostId}:${group.id}`} value={group.id}>
                      {group.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label variant="dialog-field">@ 指定群内 Bot（可选）</Label>
              <Select value={mentionBotName} onValueChange={onMentionChange}>
                <SelectTrigger className="h-8 w-full text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={DISPATCH_DEFAULT_VALUE}>按群默认规则</SelectItem>
                  {groupMembers.map((member) => (
                    <SelectItem key={member.key} value={member.name}>
                      @{member.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <p className="text-2xs text-muted-foreground">
            {groupRuleHint(selectedGroup, groupMembers)}
          </p>
        </div>
      ) : (
        <p className="rounded-lg border border-border bg-muted/35 px-3 py-2.5 text-xs text-muted-foreground">
          当前还没有可用的群聊，请先在工作区创建一个 Bot 群聊。
        </p>
      )}

      <div className="space-y-2.5 border-t border-border/80 pt-4">
        <div className="flex items-center justify-between gap-2">
          <Label variant="dialog-field">目标会话</Label>
          <div className="inline-flex rounded-md bg-muted p-0.5 text-2xs" role="group">
            {(
              [
                ['new', '新建会话'],
                ['existing', '已有会话']
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={sessionMode === mode}
                onClick={() => onSessionModeChange(mode)}
                className={cn(
                  'h-6 cursor-pointer rounded px-2.5 font-medium transition-colors',
                  sessionMode === mode
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {sessionMode === 'existing' ? (
          targetKind === 'agent' ? (
            agentTarget.chats.length > 0 ? (
              <Select
                value={agentTarget.activeChat?.sessionId ?? ''}
                onValueChange={agentTarget.setChatId}
              >
                <SelectTrigger className="h-8 w-full text-xs">
                  <SelectValue placeholder="选择一个已有会话" />
                </SelectTrigger>
                <SelectContent>
                  {agentTarget.chats.map((chat) => (
                    <SelectItem key={chat.sessionId} value={chat.sessionId}>
                      {chat.title || chat.sessionId}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p className="text-2xs text-muted-foreground">
                {agentTarget.loading
                  ? '正在读取 Agent 会话…'
                  : agentTarget.failed
                    ? '读取会话失败。'
                    : '该 Agent 暂无已有会话，可切换回「新建会话」。'}
                {agentTarget.failed ? (
                  <button
                    type="button"
                    onClick={() => void agentTarget.refresh()}
                    className="ml-1 underline"
                  >
                    重试
                  </button>
                ) : null}
              </p>
            )
          ) : targetKind === 'bot' ? (
            existingBotChats.length > 0 ? (
              <Select
                value={activeExistingBotChat?.chatId ?? ''}
                onValueChange={onExistingBotChatChange}
              >
                <SelectTrigger className="h-8 w-full text-xs">
                  <SelectValue placeholder="选择一个已有会话" />
                </SelectTrigger>
                <SelectContent>
                  {existingBotChats.map((chat) => {
                    const label = chat.title || (chat.origin === 'home' ? '主会话' : chat.chatId)
                    return (
                      <SelectItem key={chat.chatId} value={chat.chatId}>
                        {chat.closed ? `${label}（已关闭）` : label}
                      </SelectItem>
                    )
                  })}
                </SelectContent>
              </Select>
            ) : (
              <p className="text-2xs text-muted-foreground">
                {chatTreeLoading
                  ? '正在读取该 Bot 的已有会话…'
                  : '该 Bot 暂无已有会话，可切换回「新建会话」。'}
              </p>
            )
          ) : selectedGroup ? (
            <Select value={existingGroupRoomId} onValueChange={onExistingGroupRoomChange}>
              <SelectTrigger className="h-8 w-full text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={DISPATCH_GROUP_MAIN_ROOM}>
                  主聊天（{selectedGroup.name}）
                </SelectItem>
                {(selectedGroup.threads ?? []).map((thread) => (
                  <SelectItem key={thread.id} value={thread.id}>
                    话题：{thread.title || thread.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null
        ) : (
          <p className="text-2xs text-muted-foreground">
            {targetKind === 'agent'
              ? '将在左侧「Agent」分组中新建会话，使用该 Agent 的默认工作目录，并发送下方组合内容。'
              : targetKind === 'bot'
                ? '将为该 Bot 创建一个新会话，并直接发送下方组合内容。'
                : '将在群聊中新建一个独立话题，并发送下方组合内容。'}
          </p>
        )}
      </div>
    </>
  )
}
