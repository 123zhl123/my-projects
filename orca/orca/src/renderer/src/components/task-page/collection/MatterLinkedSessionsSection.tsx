import { useMemo } from 'react'
import { ArrowUpRight, Bot as BotIcon, MessageSquare, Users } from 'lucide-react'
import { useBots } from '@/lib/bot-catalog'
import { useBotGroups } from '@/lib/bot-group-list'
import { cn } from '@/lib/class-names'
import type { MatterLinkedSession } from '../../../../../shared/work-items/matter-collection-types'
import { openMatterLinkedSession } from './matter-agent-dispatch'
import { formatMatterCompactTime } from './matter-display-formatting'

export function MatterLinkedSessionsSection({
  sessions
}: {
  sessions: readonly MatterLinkedSession[]
}): React.JSX.Element | null {
  const bots = useBots()
  const groups = useBotGroups()
  const ordered = useMemo(
    () => [...sessions].sort((left, right) => right.createdAt - left.createdAt),
    [sessions]
  )

  if (ordered.length === 0) {
    return null
  }

  return (
    <section
      aria-label="已关联的 Agent 会话"
      className="space-y-2 rounded-xl border border-border/80 bg-muted/25 p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground">
          关联 Agent 会话 · {ordered.length}
        </span>
        <span className="text-2xs text-muted-foreground">点击直接进入对应会话</span>
      </div>
      <div className="space-y-1.5">
        {ordered.map((link) => {
          const isGroup = link.targetKind === 'group'
          const metaParts = [
            link.mentionBotName ? `@${link.mentionBotName}` : null,
            link.model ?? null,
            link.reasoningEffort ?? null
          ].filter((part): part is string => Boolean(part))
          return (
            <button
              key={link.id}
              type="button"
              onClick={() => void openMatterLinkedSession(link, bots, groups)}
              className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border border-border/70 bg-background px-3 py-2 text-left transition-colors hover:border-foreground/25 hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={cn(
                    'flex size-7 shrink-0 items-center justify-center rounded-md',
                    'bg-muted text-muted-foreground'
                  )}
                >
                  {isGroup ? (
                    <Users className="size-3.5" />
                  ) : link.targetKind === 'agent' ? (
                    <MessageSquare className="size-3.5" />
                  ) : (
                    <BotIcon className="size-3.5" />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-xs font-medium text-foreground">
                      {link.targetName}
                    </span>
                    <span className="text-2xs text-muted-foreground/70" aria-hidden="true">
                      /
                    </span>
                    <span className="truncate text-xs text-foreground/80">{link.sessionTitle}</span>
                  </div>
                  {metaParts.length > 0 ? (
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-2xs text-muted-foreground">
                      {metaParts.map((part) => (
                        <span
                          key={part}
                          className="rounded bg-muted px-1.5 py-0.5 text-3xs font-medium text-foreground/75"
                        >
                          {part}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2 text-2xs text-muted-foreground">
                <span className="tabular-nums">{formatMatterCompactTime(link.createdAt)}</span>
                <span className="inline-flex items-center gap-0.5 font-medium text-foreground/80 group-hover:text-foreground">
                  进入会话
                  <ArrowUpRight className="size-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </span>
              </div>
            </button>
          )
        })}
      </div>
    </section>
  )
}
