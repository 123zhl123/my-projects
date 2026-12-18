// Dedicated linked-workers card for the item detail drawer: shows every Worker attached to the item
// with its state, engine, stop control (while running), and one-click jump into its live or
// historical implementation conversation.
import { ExternalLink, Square } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type { Bot } from '../../../../../shared/bot-types'
import {
  botItemLinksOnePerChain,
  type BotItem,
  type BotItemLinkView,
  type BotItemWorkerState
} from '../../../../../shared/bots/bot-items'
import { botItemWorkerRow } from '../../../../../shared/bots/bot-item-link-rows'
import { botChatTreeWorkerRunning, WorkerStateIcon } from '../BotChatTreeWorkerRow'
import { useWorkerStop } from '../WorkerActivityRow'
import { openBotItemWorker } from './bot-item-worker-open'

type DispatchLink = Extract<BotItemLinkView, { kind: 'dispatch' }>

function workerStateLabel(state: BotItemWorkerState, t: Translate): string {
  switch (state) {
    case 'working':
      return t('bots.items.workers.state.working', '运行中')
    case 'completed':
      return t('bots.items.workers.state.completed', '已完成')
    case 'failed':
      return t('bots.items.workers.state.failed', '已失败')
    case 'stopped':
      return t('bots.items.workers.state.stopped', '已停止')
    case 'unknown':
      return t('bots.items.workers.state.unknown', '状态未知')
    case 'missing':
      return t('bots.items.workers.state.archived', '历史归档')
  }
}

function formatAgentLabel(agent: string | null | undefined): string | null {
  if (!agent) {
    return null
  }
  const lower = agent.toLowerCase()
  if (lower === 'codex') return 'Codex'
  if (lower === 'claude') return 'Claude'
  if (lower === 'antigravity') return 'Antigravity'
  if (lower === 'gemini') return 'Gemini'
  return agent
}

function WorkerCardRow({
  bot,
  chat,
  link
}: {
  bot: Bot
  chat: BotItem['chat']
  link: DispatchLink
}): React.JSX.Element {
  const t = useTranslate()
  const worker = botItemWorkerRow(link)
  const dispatchId = worker.dispatchId ?? link.ref
  const running = botChatTreeWorkerRunning(worker)
  const canStop = running && Boolean(worker.dispatchId)
  const { stopping, stop } = useWorkerStop(worker.dispatchId ?? '')
  const disabled = link.neverStarted === true
  const stateText = workerStateLabel(link.state, t)
  const engineText = formatAgentLabel(link.agent)
  const metaParts = [stateText, engineText].filter(Boolean)
  const actionLabel = running
    ? t('bots.items.workers.viewLive', '查看会话')
    : t('bots.items.workers.viewHistory', '查看历史')

  return (
    <div
      data-bot-item-worker-card={dispatchId}
      className="flex min-w-0 items-center gap-1 rounded-md border border-border/55 bg-background/85 transition-colors hover:border-border hover:bg-accent/65"
    >
      <button
        type="button"
        disabled={disabled}
        onClick={() => openBotItemWorker(bot, chat, link)}
        title={
          disabled
            ? t('bots.items.workers.neverStarted', '该 Worker 启动前失败，暂无对话记录')
            : `${worker.title}${metaParts.length > 0 ? ` (${metaParts.join(' · ')})` : ''}`
        }
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span className="flex size-3.5 shrink-0 items-center justify-center">
          <WorkerStateIcon state={worker.state} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-medium leading-4 text-foreground">
            {worker.title}
          </span>
          {metaParts.length > 0 ? (
            <span className="mt-0.5 block truncate text-[11px] leading-4 text-muted-foreground">
              {metaParts.join(' · ')}
            </span>
          ) : null}
        </span>
        {!disabled ? (
          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
            <span className="@max-[300px]:hidden">{actionLabel}</span>
            <ExternalLink className="size-3" aria-hidden />
          </span>
        ) : null}
      </button>
      {canStop ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label={t('bots.activity.stopWorker', 'Stop {{value0}}', {
                value0: worker.title
              })}
              disabled={stopping}
              onClick={stop}
              className="mr-1.5 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
            >
              <Square className="size-2.5 fill-current" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">{t('bots.activity.stop', 'Stop')}</TooltipContent>
        </Tooltip>
      ) : null}
    </div>
  )
}

export function BotItemWorkersCard({
  bot,
  item
}: {
  bot: Bot
  item: BotItem
}): React.JSX.Element | null {
  const t = useTranslate()
  const workers = botItemLinksOnePerChain(item.links).filter(
    (link): link is DispatchLink => link.kind === 'dispatch'
  )
  if (workers.length === 0) {
    return null
  }
  return (
    <section
      data-bot-item-workers-card=""
      className="flex flex-col gap-2 rounded-lg border border-border/60 bg-background/65 p-2.5 dark:bg-foreground/[0.025]"
    >
      <div className="flex items-center justify-between gap-2 px-0.5">
        <h3 className="text-[11px] font-semibold text-muted-foreground">
          {t('bots.items.workers.heading', '关联 Worker')}
        </h3>
        <span className="inline-flex items-center rounded-full bg-muted/85 px-1.5 py-px text-2xs font-medium tabular-nums text-muted-foreground">
          {workers.length}
        </span>
      </div>
      <div className="flex flex-col gap-1.5">
        {workers.map((link) => (
          <WorkerCardRow key={link.latest ?? link.ref} bot={bot} chat={item.chat} link={link} />
        ))}
      </div>
    </section>
  )
}
