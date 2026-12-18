import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Eye, MessageSquare, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'
import { useBotGroups } from '@/lib/bot-group-list'
import { useBots } from '@/lib/bot-catalog'
import { useAppStore } from '@/store'
import { botTarget, callBotRpc } from '@/lib/bot-hosts'
import { openBotGroupRoom } from '@/lib/bot-group-catalog'
import { botGroupRoomLabel } from '@/lib/bot-group-room-label'
import { botGroupRoom, type BotGroup } from '../../../../shared/bots/bot-group'
import {
  botGroupMemberViewBelongs,
  type BotGroupMemberView
} from '../../../../shared/bots/bot-group-member-view'
import { NativeChatSurface, NativeChatSurfaceFindBar } from '../native-chat/NativeChatSurface'
import { useNativeChatSurface } from '../native-chat/use-native-chat-surface'
import { NativeChatMessageList } from '../native-chat/NativeChatMessageList'
import { NativeChatComposer } from '../native-chat/composer/NativeChatComposer'
import { NativeChatPaneFileDropSurface } from '../native-chat/attachments/intake/NativeChatPaneFileDropSurface'
import { useNativeChatRevealLatest } from '../native-chat/messages/actions/use-native-chat-reveal-latest'
import { structuredAgentLabel } from '@/lib/agent-session/launch/structured-agent-session-launch-label'
import { useStructuredAgentSessionRead } from '../native-chat/session/structured/read/use-structured-agent-session-read'
import { useStructuredAgentSessionMutate } from '../native-chat/session/structured/writes/use-structured-agent-session-mutate'
import { useStructuredAgentSessionHostExecution } from '../native-chat/session/status/structured-agent-session-status-hooks'
import { useStructuredAgentSessionOptions } from '../native-chat/session/options/structured/use-structured-agent-session-options'
import { useStructuredAgentSessionTransportState } from '../native-chat/session/structured/use-structured-agent-session-transport-state'
import { useStructuredAgentSessionMessages } from '../native-chat/conversation/projection/use-structured-agent-session-messages'
import type { NativeChatLiveSession } from '../native-chat/session/terminal/read/native-chat-live-session-contract'
import type { NativeChatComposerHandle } from '../native-chat/composer/native-chat-composer-types'
import { BotChatLayoutContext } from './bot-chat-layout-context'
import { BotGroupTranscriptOwner, useBotGroupFileContexts } from './BotGroupTranscriptOwner'
import { useBotGroupMemberComposerTransport } from './use-bot-group-member-composer-transport'
import { botErrorText } from './bot-presentation'
import { toast } from 'sonner'

const NO_OPTIMISTIC: never[] = []

export function BotGroupMemberSessionView(props: {
  view: BotGroupMemberView
  tabId: string
  isVisible: boolean
  isFocusedGroup: boolean
}): React.JSX.Element {
  const groups = useBotGroups()
  const group = groups.find((group) => group.id === props.view.groupId && group.hostId === 'local')
  const t = useTranslate()
  if (!group || !botGroupMemberViewBelongs(group, props.view)) {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        {t('bots.groups.memberView.unavailable', '群组、话题或会话记录不可用。')}
      </div>
    )
  }
  return <MemberTranscript {...props} group={group} />
}

function MemberTranscript({
  group,
  view,
  tabId,
  isVisible,
  isFocusedGroup
}: {
  group: BotGroup
  view: BotGroupMemberView
  tabId: string
  isVisible: boolean
  isFocusedGroup: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const bots = useBots()
  const target = botTarget(group)
  const [sendError, setSendError] = useState<string | null>(null)
  const [stopping, setStopping] = useState(false)
  const read = useStructuredAgentSessionRead({
    sessionId: view.sessionId,
    target,
    isVisible,
    showsReplyText: true,
    promptSuggestions: false
  })
  const transport = useStructuredAgentSessionTransportState(read.state, true)
  const projection = useStructuredAgentSessionMessages(
    transport.journalItems,
    NO_OPTIMISTIC,
    transport.submissions
  )
  const files = useBotGroupFileContexts(bots, group, tabId).get(view.botId) ?? null
  const { messageListRef, revealLatest, captureRevealLatest } = useNativeChatRevealLatest()
  const composerRef = useRef<NativeChatComposerHandle>(null)
  const room = botGroupRoom(group, view.threadId)
  const bot = bots.find((entry) => entry.id === view.botId && entry.hostId === group.hostId)
  const agent = bot?.agent ?? view.agent
  const displayName = bot?.name ?? view.botName
  const active = room.members.some(
    (member) => member.botId === view.botId && member.sessionId === view.sessionId
  )
  const canChat = active && bot !== undefined && !bot.paused && group.hostId === 'local'
  const stateRef = useRef(read.state)
  useEffect(() => {
    stateRef.current = read.state
  }, [read.state])
  const { mutate, capturePresentation } = useStructuredAgentSessionMutate({
    sessionId: view.sessionId,
    target,
    stateRef,
    enabled: canChat,
    agentName: structuredAgentLabel(agent)
  })
  const hostExecution = useStructuredAgentSessionHostExecution(view.sessionId, target)
  const sessionOptions = useStructuredAgentSessionOptions({
    agent,
    sessionId: view.sessionId,
    target,
    transportEnabled: true,
    isVisible,
    providerVisible: isVisible,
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
  const readOnlyReason = !active
    ? t('bots.groups.memberView.retired', '这是退出或重新加入前的历史会话。')
    : !bot
      ? t('bots.groups.memberView.deleted', '此 Bot 已被删除，当前会话仅可只读查看。')
      : bot.paused
        ? t('bots.groups.memberView.paused', '此 Bot 已暂停，恢复后可在群内会话继续对话。')
        : null

  useEffect(() => {
    const state = useAppStore.getState()
    if (state.getTab(tabId)?.label !== displayName) {
      state.setTabLabel(tabId, displayName)
    }
  }, [displayName, tabId])

  useEffect(() => {
    if (!transport.isWorking) {
      setStopping(false)
    }
  }, [transport.isWorking])

  const session = useMemo<NativeChatLiveSession>(
    () => ({
      agent: bot?.agent ?? view.agent,
      sessionId: view.sessionId,
      messages: projection,
      status:
        read.state.status === 'error'
          ? 'error'
          : read.state.status !== 'ready'
            ? 'loading'
            : transport.isWorking
              ? 'working'
              : projection.length
                ? 'ready'
                : 'empty',
      error: read.state.error,
      hasMore: read.state.hasOlder,
      loadingEarlier: read.loadingOlder,
      olderHistoryGeneration: read.olderHistoryGeneration,
      initialHistoryAutoLoad: read.initialHistoryAutoLoad,
      loadEarlier: read.loadOlder,
      retainHistory: read.retainHistory,
      trimHistory: read.trimHistory,
      readPhase:
        read.state.status === 'error'
          ? 'error'
          : read.state.status === 'ready'
            ? 'ready'
            : 'loading',
      readCurrent: read.readCurrent
    }),
    [bot?.agent, view.agent, view.sessionId, projection, transport.isWorking, read]
  )

  const surface = useNativeChatSurface({
    tabId,
    sessionId: `member-view:${view.sessionId}`,
    isVisible,
    isFocusedGroup,
    composerRef,
    transcriptRef: messageListRef,
    fileLinkContext: files?.fileLinkContext ?? null,
    composerReady: canChat,
    conversationShown: projection.length > 0,
    menu: { showTerminalPaneActions: false, fileLinkContext: files?.fileLinkContext ?? null },
    sessionHistory: 'workspace'
  })

  const memberTransport = useBotGroupMemberComposerTransport({
    group,
    view,
    bot,
    agent,
    canChat,
    optionsSurface: sessionOptions.optionSurface,
    optionSnapshot: sessionOptions.optionSnapshot,
    capturePresentation,
    onSubmitted: revealLatest,
    captureAdmittedReveal: captureRevealLatest,
    onError: setSendError
  })

  const composerRoom = useMemo(
    () => ({
      mentions: [],
      placeholder: t(
        'bots.groups.memberView.composerPlaceholder',
        '直接与 {{name}} 对话（保留本话题上下文，不发到群聊公屏）',
        { name: displayName }
      )
    }),
    [displayName, t]
  )

  const handleStop = useCallback(() => {
    if (!canChat || stopping) {
      return
    }
    setStopping(true)
    void callBotRpc<{ result: { ok: boolean; refusal?: { message: string } } }>(
      group,
      'bots.groups.memberSession.stop',
      {
        groupId: group.id,
        ...(view.threadId ? { threadId: view.threadId } : {}),
        botId: view.botId,
        sessionId: view.sessionId
      }
    )
      .then(({ result }) => {
        if (!result.ok) {
          setStopping(false)
          toast.error(
            result.refusal?.message ??
              translate('bots.groups.stopCouldNotBeConfirmed', 'Stop could not be confirmed.')
          )
        }
      })
      .catch((error: unknown) => {
        setStopping(false)
        toast.error(botErrorText(error))
      })
  }, [canChat, group, stopping, view.botId, view.sessionId, view.threadId])

  const content = (
    <BotChatLayoutContext value>
      <NativeChatSurface
        surface={surface}
        working={transport.isWorking}
        data-bot-member-view={view.sessionId}
        data-bot-member-mode={canChat ? 'direct' : 'readonly'}
      >
        <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              void openBotGroupRoom(
                group,
                view.threadId ?? group.id,
                botGroupRoomLabel(group, view.threadId)
              ).catch((error: unknown) => toast.error(String(error)))
            }}
          >
            <ArrowLeft className="size-4" />
            {t('bots.groups.memberView.back', '返回群聊')}
          </Button>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-medium text-chat-foreground-strong">
              {displayName} · {t('bots.groups.memberView.title', '群内会话')}
            </h2>
            <p className="truncate text-xs text-chat-foreground-faint">
              {group.name} /{' '}
              {view.threadId
                ? botGroupRoomLabel(group, view.threadId)
                : t('bots.chats.home', '主聊天')}
            </p>
          </div>
          {canChat && transport.isWorking ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={stopping}
              onClick={handleStop}
              data-bot-member-stop={view.sessionId}
            >
              <Square className="size-3" />
              {stopping
                ? t('bots.groups.memberView.stopping', '正在停止…')
                : t('bots.groups.memberView.stop', '停止本 Bot')}
            </Button>
          ) : null}
          {canChat ? (
            <span className="flex items-center gap-1 text-xs text-chat-foreground-faint">
              <MessageSquare className="size-3.5" />
              {t('bots.groups.memberView.directPrivate', '群内私聊 · 仅此会话可见')}
            </span>
          ) : (
            <span className="flex items-center gap-1 text-xs text-chat-foreground-faint">
              <Eye className="size-3.5" />
              {t('bots.groups.memberView.readOnly', '只读')}
            </span>
          )}
        </header>
        {readOnlyReason ? (
          <p className="shrink-0 px-6 py-2 text-xs text-chat-foreground-faint" role="status">
            {readOnlyReason}
          </p>
        ) : null}
        {read.state.error ? (
          <p role="alert" className="shrink-0 px-6 py-2 text-sm text-chat-warning">
            {t('bots.groups.memberView.readFailed', '读取会话失败：{{message}}', {
              message: read.state.error
            })}
          </p>
        ) : null}
        {read.readCurrent && projection.length === 0 ? (
          <p className="px-6 py-8 text-sm text-chat-foreground-faint">
            {t('bots.groups.memberView.empty', '此 Bot 尚未在本话题收到消息。')}
          </p>
        ) : null}
        <div className="relative flex min-h-0 flex-1 flex-col">
          <BotGroupTranscriptOwner
            context={files}
            sessionId={view.sessionId}
            tabId={tabId}
            isVisible={isVisible}
          >
            <NativeChatMessageList
              ref={messageListRef}
              session={session}
              journalItems={transport.journalItems}
              journalSubmissions={transport.submissions}
              journalLatestTurn={transport.latestTurn}
              journalHostWork={transport.hostWork}
              subagentRoster={transport.subagentRoster}
              isVisible={isVisible}
              isWorking={transport.isWorking}
              expandSignal={false}
              structuredAttachments
              runtimeContext={files?.runtimeContext ?? null}
            />
          </BotGroupTranscriptOwner>
          <NativeChatSurfaceFindBar surface={surface} isVisible={isVisible} />
        </div>
        {canChat ? (
          <NativeChatComposer
            ref={composerRef}
            terminalTabId={tabId}
            paneKey={`member-view:${view.sessionId}`}
            draftScopeKey={`member-view:${view.sessionId}`}
            targetPtyId={null}
            agent={bot?.agent ?? view.agent}
            structuredTransport={memberTransport}
            room={composerRoom}
            isWorking={transport.isWorking}
            isStopping={stopping}
            canSend={canChat}
            onStop={handleStop}
            onSubmitted={revealLatest}
            notices={
              sendError ? [{ key: 'bot-group-member-error', kind: 'error', text: sendError }] : []
            }
          />
        ) : (
          <p className="shrink-0 border-t border-border px-6 py-3 text-xs text-chat-foreground-faint">
            {t(
              'bots.groups.memberView.note',
              '展示该 Bot 实际收到的群聊上下文、回复和工具记录。此页不发送消息，也不会新建或停止会话。'
            )}
          </p>
        )}
      </NativeChatSurface>
    </BotChatLayoutContext>
  )

  return canChat ? (
    <NativeChatPaneFileDropSurface className="relative flex h-full min-h-0 min-w-0 w-full">
      {content}
    </NativeChatPaneFileDropSurface>
  ) : (
    content
  )
}
