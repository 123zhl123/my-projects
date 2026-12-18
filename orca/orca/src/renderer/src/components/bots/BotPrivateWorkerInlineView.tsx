import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  History,
  Loader2,
  Terminal,
  Wrench
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ActivityPortalContainer } from '@/components/ui/activity-portal-container'
import { useAppStore } from '@/store'
import { useOrchestrationSessionsWorkers } from '@/lib/orchestration-session-workers'
import { openOrchestrationWorker, openWorkerTranscript } from '@/lib/open-orchestration-worker'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { cn } from '@/lib/class-names'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { AgentType } from '../../../../shared/agent-status/contracts/agent-status-types'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import type { OrchestrationSessionWorker } from '../../../../shared/orchestration-session-workers'
import type { OrchestrationPartyLocationResult } from '../../../../shared/orchestration/orchestration-caller-status'
import type { OrchestrationWorkerReadResult } from '../../../../shared/orchestration/workers/orchestration-worker-output'
import type { NativeChatMessage } from '../../../../shared/native-chat/native-chat-types'
import { workerTranscriptBlockFallbacks } from '../../../../shared/native-chat/transcript/worker-transcript-text'
import NativeChatView from '../native-chat/NativeChatView'
import { NativeChatComposerEditorOwner } from '../native-chat/composer/editor/native-chat-composer-editor-owner'
import { NativeChatHostOutageOwner } from '../native-chat/host-access/native-chat-host-outage-owner'
import { NativeChatPaneLifetime } from '../native-chat/pane/ownership/native-chat-pane-lifetime'
import { BotItemMarkdown } from './items/BotItemMarkdown'
import type { BotChatWorkerSeed } from './bot-chat-view-mode'
import {
  deduplicateSessionWorkerTabs,
  resolveWorkerTabForSelection,
  WorkerTabStatusIcon,
  workerTabStatusLabel
} from './BotPrivateChatTabs'

const EMPTY_TABS: readonly Tab[] = []

function resolveWorkerAgent(agent: string | null | undefined, fallback: AgentType): AgentType {
  return (agent as AgentType | null) || fallback
}

function workerFromSeed(seed: BotChatWorkerSeed): OrchestrationSessionWorker {
  return {
    dispatchId: seed.dispatchId,
    taskId: seed.dispatchId,
    runId: '',
    title: seed.title,
    agent: seed.agent,
    state: seed.state,
    liveness: seed.state === 'working' ? 'live' : 'exited',
    host: seed.host,
    worktreeId: seed.worktreeId,
    paneKey: null,
    chatSessionId: seed.chatSessionId,
    summary: seed.summary,
    startedAt: seed.startedAt,
    settledAt: seed.settledAt
  }
}

type FallbackResolution =
  | { kind: 'loading' }
  | { kind: 'session'; sessionId: string }
  | { kind: 'output'; output: OrchestrationWorkerReadResult }
  | { kind: 'empty'; error: string | null }

function useHistoricalWorkerFallback({
  dispatchId,
  target,
  hasDirectSession,
  enabled
}: {
  dispatchId: string
  target: RuntimeClientTarget
  hasDirectSession: boolean
  enabled: boolean
}): FallbackResolution {
  const [resolution, setResolution] = useState<FallbackResolution>({ kind: 'loading' })
  const targetKey = target.kind === 'environment' ? `env:${target.environmentId}` : 'local'

  useEffect(() => {
    if (!enabled || hasDirectSession) {
      return
    }
    let cancelled = false
    setResolution({ kind: 'loading' })

    const load = async (): Promise<void> => {
      // 1. Check whether this dispatch actually maps to a preserved structured session.
      try {
        const located = await callRuntimeRpc<OrchestrationPartyLocationResult>(
          target,
          'orchestration.partyLocation',
          { address: `dispatch:${dispatchId}`, messageIds: [] }
        )
        if (cancelled) {
          return
        }
        if (located?.location?.kind === 'chat' && located.location.sessionId) {
          setResolution({ kind: 'session', sessionId: located.location.sessionId })
          return
        }
      } catch {
        // Fall through to workerRead archive/transcript lookup.
      }

      // 2. Read archived/live transcript or terminal output directly from orchestration.
      try {
        const output = await callRuntimeRpc<OrchestrationWorkerReadResult>(
          target,
          'orchestration.workerRead',
          { dispatch: dispatchId, source: 'auto', limit: 200 }
        )
        if (cancelled) {
          return
        }
        setResolution({ kind: 'output', output })
      } catch (error) {
        if (cancelled) {
          return
        }
        setResolution({
          kind: 'empty',
          error: error instanceof Error ? error.message : null
        })
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [dispatchId, target, targetKey, hasDirectSession, enabled])

  return resolution
}

function HistoricalTranscriptMessage({
  message
}: {
  message: NativeChatMessage
}): React.JSX.Element | null {
  const [toolsOpen, setToolsOpen] = useState(false)
  const fallbacks = useMemo(() => workerTranscriptBlockFallbacks(message.blocks), [message.blocks])
  const textParts: string[] = []
  const toolEntries: { label: string; detail: string; isError?: boolean }[] = []

  message.blocks.forEach((block, index) => {
    if (block.type === 'text') {
      const trimmed = block.text.trim()
      if (trimmed) {
        textParts.push(trimmed)
      }
    } else if (block.type === 'tool-call') {
      let inputText = ''
      try {
        inputText = JSON.stringify(block.input, null, 2)
      } catch {
        inputText = String(block.input ?? '')
      }
      toolEntries.push({ label: block.name, detail: inputText })
    } else if (block.type === 'tool-result') {
      toolEntries.push({
        label: block.isError ? '工具报错' : '工具输出',
        detail: block.output,
        isError: block.isError
      })
    } else {
      const fallback = fallbacks.get(index)
      if (fallback) {
        textParts.push(fallback)
      }
    }
  })

  if (textParts.length === 0 && toolEntries.length === 0) {
    return null
  }

  const isUser = message.role === 'user'
  const isSystem = message.role === 'system' || message.role === 'reasoning'
  const roleLabel = isUser
    ? '任务指令 / 输入'
    : message.role === 'assistant'
      ? 'Worker 回复'
      : message.role === 'tool'
        ? '工具调用'
        : message.role === 'reasoning'
          ? '思考过程'
          : '系统记录'

  return (
    <div
      className={cn(
        'rounded-lg border px-3.5 py-2.5 text-xs',
        isUser
          ? 'ml-8 border-border/70 bg-muted/55'
          : isSystem
            ? 'border-border/50 bg-muted/25 text-muted-foreground'
            : 'border-border/65 bg-background'
      )}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span className="font-medium text-foreground/80">{roleLabel}</span>
        {message.timestamp ? (
          <span className="tabular-nums">
            {new Date(message.timestamp).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit'
            })}
          </span>
        ) : null}
      </div>
      {textParts.length > 0 ? <BotItemMarkdown text={textParts.join('\n\n')} /> : null}
      {toolEntries.length > 0 ? (
        <div className={cn(textParts.length > 0 && 'mt-2 border-t border-border/50 pt-2')}>
          <button
            type="button"
            onClick={() => setToolsOpen((open) => !open)}
            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
          >
            <ChevronRight
              className={cn('size-3 transition-transform', toolsOpen && 'rotate-90')}
            />
            <Wrench className="size-3" />
            <span>
              {toolEntries.length} 条工具调用记录
            </span>
          </button>
          {toolsOpen ? (
            <div className="mt-1.5 space-y-1.5">
              {toolEntries.map((entry, idx) => (
                <div
                  key={`${entry.label}-${idx}`}
                  className={cn(
                    'rounded-md border px-2.5 py-1.5 font-mono text-[11px]',
                    entry.isError
                      ? 'border-destructive/30 bg-destructive/5 text-destructive'
                      : 'border-border/50 bg-muted/40 text-muted-foreground'
                  )}
                >
                  <div className="font-sans font-medium text-foreground/85">{entry.label}</div>
                  {entry.detail ? (
                    <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all text-[11px] leading-relaxed">
                      {entry.detail.length > 2000
                        ? `${entry.detail.slice(0, 2000)}\n…(已截断)`
                        : entry.detail}
                    </pre>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

export function BotPrivateWorkerInlineView({
  chatId,
  dispatchId,
  seed,
  target,
  fallbackAgent,
  groupId,
  isVisible,
  isFocusedGroup,
  onBackToChat
}: {
  chatId: string
  dispatchId: string
  seed?: BotChatWorkerSeed
  target: RuntimeClientTarget
  fallbackAgent: AgentType
  groupId: string | undefined
  isVisible: boolean
  isFocusedGroup: boolean
  onBackToChat: () => void
}): React.JSX.Element {
  const sessionIds = useMemo(() => [chatId], [chatId])
  const workersBySession = useOrchestrationSessionsWorkers(target, sessionIds, {
    visible: isVisible
  })
  const liveWorker = useMemo(() => {
    const raw = workersBySession.get(chatId)
    if (!raw || raw.length === 0) {
      return undefined
    }
    const deduped = deduplicateSessionWorkerTabs(raw)
    return resolveWorkerTabForSelection(deduped, raw, dispatchId, seed?.chatSessionId ?? null) ?? undefined
  }, [workersBySession, chatId, dispatchId, seed?.chatSessionId])
  const worker = useMemo<OrchestrationSessionWorker | undefined>(
    () => liveWorker ?? (seed ? workerFromSeed(seed) : undefined),
    [liveWorker, seed]
  )

  const directSessionId = worker?.chatSessionId ?? null
  const fallback = useHistoricalWorkerFallback({
    dispatchId: worker?.dispatchId ?? dispatchId,
    target,
    hasDirectSession: Boolean(directSessionId),
    enabled: Boolean(worker) && isVisible
  })

  const workerSessionId =
    directSessionId ?? (fallback.kind === 'session' ? fallback.sessionId : null)

  const existingWorkerTabId = useAppStore((state) => {
    if (!workerSessionId || !worker?.worktreeId) {
      return null
    }
    const tabs = state.unifiedTabsByWorktree[worker.worktreeId] ?? EMPTY_TABS
    return (
      tabs.find(
        (tab) => tab.contentType === 'agent-session' && tab.entityId === workerSessionId
      )?.id ?? null
    )
  })

  if (!worker) {
    return (
      <div
        className="flex h-full min-h-0 w-full flex-col items-center justify-center gap-3 bg-background p-6 text-center"
        data-bot-private-worker-inline={dispatchId}
      >
        <p className="text-sm text-muted-foreground">正在加载 Worker 会话信息…</p>
        <Button variant="outline" size="sm" onClick={onBackToChat}>
          <ArrowLeft className="size-3.5" />
          返回主聊天
        </Button>
      </div>
    )
  }

  const statusLabel = workerTabStatusLabel(worker)
  const canOpenExternally = Boolean(worker.worktreeId || workerSessionId || worker.paneKey)
  const tabId = existingWorkerTabId ?? `bot-inline-worker:${workerSessionId ?? worker.dispatchId}`
  const ownerKey = target.kind === 'environment' ? `runtime:${target.environmentId}` : 'local'
  const reportBody = seed?.reportBody ?? null

  return (
    <div
      className="flex h-full min-h-0 w-full flex-col bg-background"
      data-bot-private-worker-inline={worker.dispatchId}
      data-worker-session-id={workerSessionId ?? undefined}
    >
      <header className="flex shrink-0 items-center gap-2.5 border-b border-border px-4 py-2">
        <Button variant="ghost-muted" size="xs" data-bot-worker-back-chat="" onClick={onBackToChat}>
          <ArrowLeft className="size-3.5" />
          主聊天
        </Button>
        <span aria-hidden className="h-3.5 w-px bg-border" />
        <WorkerTabStatusIcon worker={worker} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-xs font-medium text-foreground">{worker.title}</h2>
        </div>
        <span className="shrink-0 rounded-full border border-border/80 bg-muted/60 px-2 py-0.5 text-2xs text-muted-foreground">
          {[statusLabel, worker.agent].filter(Boolean).join(' · ')}
        </span>
        {canOpenExternally ? (
          <Button
            variant="ghost-muted"
            size="xs"
            onClick={() =>
              openOrchestrationWorker({ ...worker, chatSessionId: workerSessionId }, target)
            }
          >
            <ExternalLink className="size-3.5" />
            在工作区打开
          </Button>
        ) : null}
      </header>

      {workerSessionId ? (
        <div className="relative flex min-h-0 flex-1 flex-col">
          <NativeChatPaneLifetime key={`${ownerKey}:${workerSessionId}`} isVisible={isVisible}>
            <NativeChatHostOutageOwner target={target}>
              <NativeChatComposerEditorOwner>
                <ActivityPortalContainer visible={isVisible}>
                  <NativeChatView
                    mode="structured"
                    tabId={tabId}
                    groupId={groupId}
                    sessionId={workerSessionId}
                    agent={resolveWorkerAgent(worker.agent, fallbackAgent)}
                    isVisible={isVisible}
                    isFocusedGroup={isFocusedGroup}
                    target={target}
                  />
                </ActivityPortalContainer>
              </NativeChatComposerEditorOwner>
            </NativeChatHostOutageOwner>
          </NativeChatPaneLifetime>
        </div>
      ) : fallback.kind === 'loading' ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2.5 p-8 text-center text-xs text-muted-foreground">
          <Loader2 className="size-5 animate-spin text-muted-foreground/70" />
          <span>正在读取 Worker 历史实现记录…</span>
        </div>
      ) : fallback.kind === 'output' && fallback.output.source === 'transcript' ? (
        <div
          className="scrollbar-sleek flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-4"
          data-bot-worker-archived-transcript={worker.dispatchId}
        >
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/35 px-3 py-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <History className="size-3.5 shrink-0" />
                <span>
                  {fallback.output.archived
                    ? '历史实现对话记录（Worker 已释放 · 只读）'
                    : 'Worker 实现对话记录（只读）'}
                </span>
                <span className="text-border">·</span>
                <span className="tabular-nums">
                  {fallback.output.transcript.messages.length} 条记录
                </span>
              </span>
              {target.kind === 'local' ? (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => void openWorkerTranscript(worker.dispatchId, target)}
                >
                  <FileText className="size-3" />
                  打开原始日志
                </Button>
              ) : null}
            </div>
            {fallback.output.transcript.messages.length > 0 ? (
              <div className="flex flex-col gap-2.5">
                {fallback.output.transcript.messages.map((message, index) => (
                  <HistoricalTranscriptMessage
                    key={message.id || `${message.role}-${index}`}
                    message={message}
                  />
                ))}
              </div>
            ) : (
              <p className="rounded-lg border border-border/50 bg-muted/20 px-4 py-6 text-center text-xs text-muted-foreground">
                暂无可展示的历史对话消息。
              </p>
            )}
            {worker.summary || reportBody ? (
              <div className="rounded-lg border border-border/70 bg-muted/30 p-3.5 text-xs">
                <div className="mb-1.5 font-medium text-foreground">Worker 完成回报</div>
                {worker.summary ? (
                  <p className="font-medium text-foreground/90">{worker.summary}</p>
                ) : null}
                {reportBody ? (
                  <div className="mt-1.5">
                    <BotItemMarkdown text={reportBody} />
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : fallback.kind === 'output' && fallback.output.source === 'terminal' ? (
        <div
          className="scrollbar-sleek flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-4"
          data-bot-worker-archived-terminal={worker.dispatchId}
        >
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/35 px-3 py-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Terminal className="size-3.5 shrink-0" />
                <span>
                  {fallback.output.archived
                    ? '历史终端输出归档（Worker 已释放 · 只读）'
                    : 'Worker 终端输出快照（只读）'}
                </span>
              </span>
              {target.kind === 'local' ? (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => void openWorkerTranscript(worker.dispatchId, target)}
                >
                  <FileText className="size-3" />
                  打开原始日志
                </Button>
              ) : null}
            </div>
            {worker.summary || reportBody ? (
              <div className="rounded-lg border border-border/70 bg-muted/30 p-3.5 text-xs">
                <div className="mb-1.5 font-medium text-foreground">Worker 完成回报</div>
                {worker.summary ? (
                  <p className="font-medium text-foreground/90">{worker.summary}</p>
                ) : null}
                {reportBody ? (
                  <div className="mt-1.5">
                    <BotItemMarkdown text={reportBody} />
                  </div>
                ) : null}
              </div>
            ) : null}
            <pre className="scrollbar-sleek overflow-x-auto rounded-lg border border-border/60 bg-muted/40 p-3.5 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap break-words text-foreground/90">
              {fallback.output.terminal.tail.join('\n') || '（无终端输出内容）'}
            </pre>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <span className="inline-flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
            <Terminal className="size-5" />
          </span>
          <div className="max-w-md space-y-1.5">
            <p className="text-sm font-medium text-foreground">{worker.title}</p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {worker.summary?.trim() || '该 Worker 暂无可内嵌展示的对话记录。'}
            </p>
            {reportBody ? (
              <div className="mt-2 rounded-lg border border-border/60 bg-muted/30 p-3 text-left text-xs">
                <BotItemMarkdown text={reportBody} />
              </div>
            ) : null}
          </div>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
            {target.kind === 'local' ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void openWorkerTranscript(worker.dispatchId, target)}
              >
                <FileText className="size-3.5" />
                查看原始日志
              </Button>
            ) : null}
            {canOpenExternally ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => openOrchestrationWorker(worker, target)}
              >
                <ExternalLink className="size-3.5" />
                在工作区打开
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" onClick={onBackToChat}>
              返回主聊天
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
