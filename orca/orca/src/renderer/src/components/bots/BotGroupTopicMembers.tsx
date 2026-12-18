import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Loader2, Plus, UserMinus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { structuredAgentLabel } from '@/lib/agent-session/launch/structured-agent-session-launch-label'
import { useBots } from '@/lib/bot-catalog'
import { openBotGroupMemberView } from '@/lib/bot-group-member-view-open'
import { botRefKey, botTarget } from '@/lib/bot-hosts'
import { callBotGroupRpc } from '@/lib/bot-group-rpc'
import { refreshBotHostGroups } from '@/lib/bot-group-list'
import { useBotHostOffline } from '@/lib/bot-host-views'
import { botGroupRemoteKey, botGroupRoom, type BotGroup } from '../../../../shared/bots/bot-group'
import { parseRoutableExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { Bot } from '../../../../shared/bot-types'
import { NativeChatSessionOptionPickers } from '../native-chat/session/options/controls/NativeChatSessionOptionPickers'
import { useStructuredAgentSessionOptions } from '../native-chat/session/options/structured/use-structured-agent-session-options'
import { useStructuredAgentSessionHostExecution } from '../native-chat/session/status/structured-agent-session-status-hooks'
import { useStructuredAgentSessionRead } from '../native-chat/session/structured/read/use-structured-agent-session-read'
import { useStructuredAgentSessionTransportState } from '../native-chat/session/structured/use-structured-agent-session-transport-state'
import { useStructuredAgentSessionMutate } from '../native-chat/session/structured/writes/use-structured-agent-session-mutate'
import { BotAvatar } from './BotAvatar'
import { groupMemberKeys, withUnlistedMembers } from './bot-group-members-dialog-roster'

function TopicMemberModelPicker({
  group,
  bot,
  sessionId
}: {
  group: BotGroup
  bot: Bot
  sessionId: string
}): React.JSX.Element | null {
  const target = botTarget(group)
  const read = useStructuredAgentSessionRead({
    sessionId,
    target,
    isVisible: true,
    showsReplyText: false,
    promptSuggestions: false
  })
  const transport = useStructuredAgentSessionTransportState(read.state, true)
  const stateRef = useRef(read.state)
  useEffect(() => {
    stateRef.current = read.state
  }, [read.state])
  const { mutate, capturePresentation } = useStructuredAgentSessionMutate({
    sessionId,
    target,
    stateRef,
    enabled: true,
    agentName: structuredAgentLabel(bot.agent)
  })
  const hostExecution = useStructuredAgentSessionHostExecution(sessionId, target)
  const sessionOptions = useStructuredAgentSessionOptions({
    agent: bot.agent,
    sessionId,
    target,
    transportEnabled: true,
    isVisible: true,
    providerVisible: true,
    providerStarting: hostExecution.phase === 'starting',
    ...(hostExecution.phase === 'ready' ? { providerRunning: true } : {}),
    hostOptionStamp: hostExecution.optionStamp,
    fence: read.state.fence,
    turnId: transport.turnId,
    hasTurn: transport.latestTurn != null || transport.submissions.length > 0,
    unloadedTurnRevisions: read.state.unloadedTurnRevisions,
    mutate,
    capturePresentation
  })
  if (!sessionOptions.optionSnapshot.some((descriptor) => descriptor.category === 'model')) {
    return null
  }
  return (
    <div className="pl-7" data-topic-member-model={bot.id}>
      <NativeChatSessionOptionPickers
        surface={sessionOptions.optionSurface}
        snapshot={sessionOptions.optionSnapshot}
        isWorking={transport.isWorking}
        popoverSide="bottom"
        popoverAlign="end"
        triggerClassName="h-6 max-w-full px-1.5 text-xs text-muted-foreground hover:text-foreground"
      />
    </div>
  )
}

export function BotGroupTopicMembers({
  group,
  threadId
}: {
  group: BotGroup
  threadId?: string
}): React.JSX.Element {
  const t = useTranslate()
  const catalog = useBots()
  const offline = useBotHostOffline(group.hostId)
  const [pending, setPending] = useState<string | null>(null)
  const byKey = new Map(withUnlistedMembers(catalog, group).map((bot) => [botRefKey(bot), bot]))
  const roster = groupMemberKeys(group).flatMap((key) => byKey.get(key) ?? [])
  const excluded = new Set(group.topicExcludedMembers?.[threadId ?? 'main'] ?? [])
  const memberId = (bot: Bot) => {
    const host = parseRoutableExecutionHostId(bot.hostId)
    return host?.kind === 'runtime'
      ? botGroupRemoteKey({ environmentId: host.environmentId, botId: bot.id })
      : bot.id
  }
  const room = botGroupRoom(group, threadId)
  const present = roster.filter((bot) => !excluded.has(memberId(bot)))
  const left = roster.filter((bot) => excluded.has(memberId(bot)))
  const change = async (bot: Bot, present: boolean): Promise<void> => {
    const id = memberId(bot)
    setPending(id)
    try {
      await callBotGroupRpc(group, 'bots.groups.topicMember', {
        groupId: group.id,
        revision: group.revision,
        threadId,
        memberId: id,
        present
      })
      await refreshBotHostGroups(group.hostId)
    } catch (error) {
      toast.error(String(error))
    } finally {
      setPending(null)
    }
  }
  return (
    <section data-bot-topic-members="" className="space-y-1 border-b border-border px-1 pb-3">
      <div className="flex items-center gap-2">
        <h3 className="min-w-0 flex-1 text-xs font-semibold">
          {t('bots.groups.topic.members', '本次话题成员')}{' '}
          <span className="font-normal text-muted-foreground">{present.length}</span>
        </h3>
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  disabled={offline || pending !== null || left.length === 0}
                  aria-label={t('bots.groups.topic.add', '添加本次话题成员')}
                >
                  <Plus className="size-4" />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>
              {left.length
                ? t('bots.groups.topic.add', '添加本次话题成员')
                : t('bots.groups.topic.allJoined', '群组成员均已加入本次话题')}
            </TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>
              {t('bots.groups.topic.rejoin', '重新加入本次话题')}
            </DropdownMenuLabel>
            {left.map((bot) => (
              <DropdownMenuItem key={botRefKey(bot)} onSelect={() => void change(bot, true)}>
                <BotAvatar bot={bot} className="size-6 rounded-full" />
                <span className="truncate">{bot.name}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {present.map((bot) => {
        const member =
          bot.hostId === group.hostId
            ? room.members.find((entry) => entry.botId === bot.id)
            : undefined
        return (
          <div
            key={botRefKey(bot)}
            data-topic-member-id={memberId(bot)}
            className="flex flex-col gap-0.5 rounded-md py-0.5"
          >
            <div className="flex items-center gap-2">
              <BotAvatar bot={bot} className="size-6 shrink-0 rounded-full text-xs" />
              <span className="min-w-0 flex-1 truncate text-[13px]" title={bot.name}>
                {bot.name}
              </span>
              <Button
                variant="ghost"
                size="xs"
                className="shrink-0 gap-0.5 px-1 text-muted-foreground"
                disabled={group.hostId !== 'local' || bot.hostId !== group.hostId}
                onClick={() =>
                  void openBotGroupMemberView(group, threadId, bot).catch((error: unknown) =>
                    toast.error(String(error))
                  )
                }
              >
                {t('bots.groups.topic.viewSession', '群内会话')}
                <ArrowUpRight className="size-3" />
              </Button>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    disabled={offline || pending !== null}
                    aria-label={t('bots.groups.topic.leaveNamed', '让 {{name}} 退出本次话题', {
                      name: bot.name
                    })}
                    onClick={() => void change(bot, false)}
                  >
                    {pending === memberId(bot) ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <UserMinus className="size-3" />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t('bots.groups.topic.leave', '退出本次话题')}</TooltipContent>
              </Tooltip>
            </div>
            {member && bot.agent && !offline && !bot.paused ? (
              <TopicMemberModelPicker group={group} bot={bot} sessionId={member.sessionId} />
            ) : null}
          </div>
        )
      })}
      {present.length === 0 ? (
        <p className="py-3 text-xs text-muted-foreground">
          {t('bots.groups.topic.empty', '本次话题暂无成员，点击 + 重新加入。')}
        </p>
      ) : null}
    </section>
  )
}
