import { MatterSendContentFields } from './MatterSendContentFields'
import { useMatterAgentTarget } from './use-matter-agent-target'
import { runMatterDispatch, submitMatterDispatch } from './matter-dispatch-submit'
import { useEffect, useMemo, useState } from 'react'
import { AlertCircle, Loader2, Send } from 'lucide-react'
import { toast } from 'sonner'
import { useBotOwnChatTree } from '@/components/bots/use-bot-chat-tree'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useBots } from '@/lib/bot-catalog'
import { useBotGroups } from '@/lib/bot-group-list'
import type {
  CollectedMatter,
  MatterCachedFile,
  MatterLinkedSession
} from '../../../../../shared/work-items/matter-collection-types'
import { openMatterLinkedSession } from './matter-agent-dispatch'
import { composeMatterDispatchMessage } from './matter-dispatch-message'
import { loadMatterCachedFiles } from './matter-file-presentation'
import { resolveMatterTitle } from './matter-display-formatting'
import {
  DISPATCH_DEFAULT_VALUE,
  DISPATCH_GROUP_MAIN_ROOM,
  MatterSendTargetFields,
  resolveGroupMemberChoices,
  type DispatchSessionMode,
  type DispatchTargetKind
} from './MatterSendTargetFields'
import { useMatterBotModelOptions } from './use-matter-bot-model-options'

export function MatterSendToAgentDialog({
  open,
  item,
  onOpenChange,
  onDispatched
}: {
  open: boolean
  item: CollectedMatter
  onOpenChange: (open: boolean) => void
  onDispatched: (link: MatterLinkedSession) => Promise<void>
}): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88vh] flex-col p-0 sm:max-w-[580px]">
        {open ? (
          <MatterSendToAgentDialogBody
            item={item}
            onClose={() => onOpenChange(false)}
            onDispatched={onDispatched}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function MatterSendToAgentDialogBody({
  item,
  onClose,
  onDispatched
}: {
  item: CollectedMatter
  onClose: () => void
  onDispatched: (link: MatterLinkedSession) => Promise<void>
}): React.JSX.Element {
  const bots = useBots()
  const groups = useBotGroups()
  const [targetKind, setTargetKind] = useState<DispatchTargetKind>(() =>
    bots.length > 0 ? 'bot' : groups.length > 0 ? 'group' : 'agent'
  )
  const [botId, setBotId] = useState(() => bots[0]?.id ?? '')
  const [groupId, setGroupId] = useState(() => groups[0]?.id ?? '')
  const [sessionMode, setSessionMode] = useState<DispatchSessionMode>('new')
  const agentTarget = useMatterAgentTarget(sessionMode, targetKind === 'agent')
  const [existingBotChatId, setExistingBotChatId] = useState('')
  const [existingGroupRoomId, setExistingGroupRoomId] = useState(DISPATCH_GROUP_MAIN_ROOM)
  const [modelSelection, setModelSelection] = useState(DISPATCH_DEFAULT_VALUE)
  const [effortSelection, setEffortSelection] = useState(DISPATCH_DEFAULT_VALUE)
  const [mentionBotName, setMentionBotName] = useState(DISPATCH_DEFAULT_VALUE)
  const [includeBody, setIncludeBody] = useState(true)
  const [includeMessages, setIncludeMessages] = useState(true)
  const [extraInstruction, setExtraInstruction] = useState('')
  const [jumpAfterSend, setJumpAfterSend] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [cachedFiles, setCachedFiles] = useState<ReadonlyMap<string, MatterCachedFile>>(
    () => new Map()
  )

  useEffect(() => {
    let cancelled = false
    void loadMatterCachedFiles(item.sources).then((found) => {
      if (!cancelled) {
        setCachedFiles(found)
      }
    })
    return () => {
      cancelled = true
    }
  }, [item.sources])

  const selectedBot = useMemo(
    () => bots.find((entry) => entry.id === botId) ?? bots[0] ?? null,
    [bots, botId]
  )
  const selectedGroup = useMemo(
    () => groups.find((entry) => entry.id === groupId) ?? groups[0] ?? null,
    [groups, groupId]
  )

  const chatTree = useBotOwnChatTree(
    targetKind === 'bot' && sessionMode === 'existing' ? selectedBot : null
  )
  const existingBotChats = useMemo(
    () => chatTree.chats.filter((chat) => !chat.run),
    [chatTree.chats]
  )
  const activeExistingBotChat = useMemo(
    () =>
      existingBotChats.find((chat) => chat.chatId === existingBotChatId) ??
      existingBotChats[0] ??
      null,
    [existingBotChats, existingBotChatId]
  )

  const effectiveModelOverride =
    modelSelection === DISPATCH_DEFAULT_VALUE ? undefined : modelSelection
  const modelOptions = useMatterBotModelOptions(
    targetKind === 'agent' ? agentTarget.modelTarget : targetKind === 'bot' ? selectedBot : null,
    targetKind !== 'group',
    effectiveModelOverride,
    effortSelection === DISPATCH_DEFAULT_VALUE ? undefined : effortSelection
  )
  const validEffortSelection =
    effortSelection !== DISPATCH_DEFAULT_VALUE &&
    modelOptions.effortChoices.some((choice) => choice.value === effortSelection)
      ? effortSelection
      : DISPATCH_DEFAULT_VALUE

  const groupMembers = useMemo(
    () => resolveGroupMemberChoices(selectedGroup, bots),
    [selectedGroup, bots]
  )
  const activeMentionBotName =
    targetKind === 'group' &&
    mentionBotName !== DISPATCH_DEFAULT_VALUE &&
    groupMembers.some((member) => member.name === mentionBotName)
      ? mentionBotName
      : undefined

  const composed = useMemo(
    () =>
      composeMatterDispatchMessage({
        item,
        includeBody,
        includeMessages,
        extraInstruction,
        mentionBotName: activeMentionBotName,
        cachedFiles
      }),
    [item, includeBody, includeMessages, extraInstruction, activeMentionBotName, cachedFiles]
  )

  const emailTitle = resolveMatterTitle(item)
  const canSubmit =
    !submitting &&
    !composed.isEmpty &&
    (targetKind === 'agent'
      ? sessionMode === 'new' || Boolean(agentTarget.activeChat)
      : targetKind === 'bot'
        ? Boolean(selectedBot && (sessionMode === 'new' || activeExistingBotChat))
        : Boolean(selectedGroup))

  const handleSubmit = async (): Promise<void> => {
    if (!canSubmit) {
      return
    }
    await runMatterDispatch(
      async () => {
        const link = await submitMatterDispatch({
          targetKind,
          agent: agentTarget.agent,
          existingAgentChat: agentTarget.activeChat,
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
          fallbackTitle: emailTitle
        })
        await onDispatched(link)
        toast.success(`已发送给「${link.targetName}」`)
        onClose()
        if (jumpAfterSend) {
          await openMatterLinkedSession(link, bots, groups)
        }
      },
      setSubmitting,
      setError
    )
  }

  return (
    <>
      <DialogHeader className="shrink-0 border-b border-border px-6 py-4 pr-12">
        <DialogTitle>发送给 Agent 执行</DialogTitle>
        <DialogDescription className="truncate">
          将邮件「{emailTitle}」发送给单 Agent、Bot 或群聊，并记录关联会话便于随时跳转。
        </DialogDescription>
      </DialogHeader>

      <div className="scrollbar-sleek min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-4">
        <MatterSendTargetFields
          agentTarget={agentTarget}
          onAgentChange={(agent) => {
            agentTarget.setAgent(agent)
            agentTarget.setChatId('')
            setModelSelection(DISPATCH_DEFAULT_VALUE)
            setEffortSelection(DISPATCH_DEFAULT_VALUE)
          }}
          bots={bots}
          groups={groups}
          targetKind={targetKind}
          selectedBot={selectedBot}
          selectedGroup={selectedGroup}
          groupMembers={groupMembers}
          modelOptions={modelOptions}
          modelSelection={modelSelection}
          effortSelection={validEffortSelection}
          mentionBotName={mentionBotName}
          sessionMode={sessionMode}
          existingBotChats={existingBotChats}
          activeExistingBotChat={activeExistingBotChat}
          chatTreeLoading={chatTree.state === 'loading'}
          existingGroupRoomId={existingGroupRoomId}
          onTargetKindChange={(kind) => {
            setTargetKind(kind)
            setModelSelection(DISPATCH_DEFAULT_VALUE)
            setEffortSelection(DISPATCH_DEFAULT_VALUE)
            setError('')
          }}
          onBotChange={(nextId) => {
            setBotId(nextId)
            setModelSelection(DISPATCH_DEFAULT_VALUE)
            setEffortSelection(DISPATCH_DEFAULT_VALUE)
            setExistingBotChatId('')
          }}
          onGroupChange={(nextId) => {
            setGroupId(nextId)
            setExistingGroupRoomId(DISPATCH_GROUP_MAIN_ROOM)
            setMentionBotName(DISPATCH_DEFAULT_VALUE)
          }}
          onModelChange={(model) => {
            setModelSelection(model)
            setEffortSelection(DISPATCH_DEFAULT_VALUE)
          }}
          onEffortChange={setEffortSelection}
          onMentionChange={setMentionBotName}
          onSessionModeChange={setSessionMode}
          onExistingBotChatChange={setExistingBotChatId}
          onExistingGroupRoomChange={setExistingGroupRoomId}
        />

        <MatterSendContentFields
          sourceCount={item.sources.length}
          includeBody={includeBody}
          includeMessages={includeMessages}
          extraInstruction={extraInstruction}
          composed={composed}
          onIncludeBody={setIncludeBody}
          onIncludeMessages={setIncludeMessages}
          onExtraInstruction={setExtraInstruction}
        />

        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-destructive"
          >
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
            <span className="whitespace-pre-wrap">{error}</span>
          </div>
        ) : null}
      </div>

      <DialogFooter className="shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-background/90 px-6 py-3.5 sm:justify-between">
        <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
          <Checkbox
            checked={jumpAfterSend}
            onCheckedChange={(checked) => setJumpAfterSend(checked === true)}
          />
          <span>发送后立即跳转到会话</span>
        </label>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" disabled={submitting} onClick={onClose}>
            取消
          </Button>
          <Button size="sm" disabled={!canSubmit} onClick={() => void handleSubmit()}>
            {submitting ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Send className="size-3.5" />
            )}
            发送执行
          </Button>
        </div>
      </DialogFooter>
    </>
  )
}
