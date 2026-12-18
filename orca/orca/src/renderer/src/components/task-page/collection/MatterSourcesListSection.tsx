import { Check, Loader2, Plus, Search, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  resolveMatterSourceMode,
  type MatterCollectionMode,
  type MatterSource
} from '../../../../../shared/work-items/matter-collection-types'
import { MATTER_COLLECTION_MODE_OPTIONS } from './matter-categories'

export function MatterSourcesListSection({
  sources,
  kind,
  query,
  results,
  busy,
  onKindChange,
  onQueryChange,
  onSearch,
  onAddSource,
  onPatchSource,
  onRemoveSource
}: {
  sources: readonly MatterSource[]
  kind: MatterSource['kind']
  query: string
  results: readonly MatterSource[]
  busy: boolean
  onKindChange: (kind: MatterSource['kind']) => void
  onQueryChange: (query: string) => void
  onSearch: () => void
  onAddSource: (source: MatterSource) => void
  onPatchSource: (id: string, patch: Partial<MatterSource>) => void
  onRemoveSource: (id: string) => void
}): React.JSX.Element {
  return (
    <section className="space-y-3">
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            检测来源 · {sources.length}
          </h3>
        </div>
        <p className="text-2xs text-muted-foreground">
          群聊默认收集「全部有用信息」（自动忽略易小蓝、群内 PR 审批与 DIMA
          建单消息；「需求开发」仅收录明确与本人相关的事项），私聊默认「仅与我相关」，可按来源单独调整。
        </p>
      </div>

      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          onSearch()
        }}
      >
        <Select
          value={kind}
          onValueChange={(value) => {
            if (value === 'group' || value === 'direct' || value === 'todo') {
              onKindChange(value)
            }
          }}
        >
          <SelectTrigger size="sm" density="compact" className="w-32">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="group">群聊</SelectItem>
            <SelectItem value="direct">私聊</SelectItem>
            <SelectItem value="todo">蚂蚁钉待办</SelectItem>
          </SelectContent>
        </Select>
        <div className="relative min-w-44 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="h-8 pl-8 text-[13px]"
            aria-label="搜索群聊或联系人"
            disabled={kind === 'todo'}
            placeholder={
              kind === 'todo'
                ? '待办来源无需搜索，直接添加'
                : kind === 'group'
                  ? '输入群名搜索'
                  : '输入联系人姓名或花名'
            }
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
          />
        </div>
        <Button
          size="sm"
          variant="outline"
          type="submit"
          disabled={busy || kind === 'todo' || !query.trim()}
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
          搜索
        </Button>
      </form>

      {results.length > 0 ? (
        <div className="scrollbar-sleek max-h-44 overflow-y-auto rounded-lg border border-border bg-card divide-y divide-border">
          {results.map((source) => {
            const added = sources.some((item) => item.id === source.id)
            return (
              <div className="flex items-center justify-between gap-3 px-3 py-2" key={source.id}>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-foreground">{source.name}</p>
                  {source.userId ? (
                    <p className="truncate font-mono text-2xs text-muted-foreground">
                      {source.userId}
                    </p>
                  ) : null}
                </div>
                <Button
                  size="xs"
                  variant={added ? 'ghost' : 'outline'}
                  disabled={added}
                  onClick={() => onAddSource(source)}
                >
                  {added ? (
                    <>
                      <Check className="size-3" />
                      已添加
                    </>
                  ) : (
                    <>
                      <Plus className="size-3" />
                      添加
                    </>
                  )}
                </Button>
              </div>
            )
          })}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-lg border border-border bg-card divide-y divide-border">
        {sources.length > 0 ? (
          sources.map((source) => {
            const mode = resolveMatterSourceMode(source)
            return (
              <div className="space-y-2.5 px-3.5 py-2.5" key={source.id}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[13px] font-medium text-foreground">
                        {source.name}
                      </span>
                      <Badge variant="secondary" className="h-4 px-1.5 text-3xs font-normal">
                        {source.kind === 'todo'
                          ? '待办'
                          : source.kind === 'group'
                            ? '群聊'
                            : '私聊'}
                      </Badge>
                    </div>
                    {source.lastSuccessAt ? (
                      <p className="mt-0.5 text-2xs tabular-nums text-muted-foreground">
                        上次读取 {new Date(source.lastSuccessAt).toLocaleString('zh-CN')}
                      </p>
                    ) : null}
                    {source.error ? (
                      <p className="mt-0.5 text-2xs text-destructive">{source.error}</p>
                    ) : null}
                  </div>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        className="shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        aria-label={`移除来源 ${source.name}`}
                        onClick={() => onRemoveSource(source.id)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top" sideOffset={4}>
                      移除来源
                    </TooltipContent>
                  </Tooltip>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  {source.kind === 'todo' ? (
                    <p className="text-2xs text-muted-foreground">
                      由我执行的未完成待办，一条一封；持续同步已导入记录，不修改钉钉待办。
                    </p>
                  ) : (
                    <Select
                      value={mode}
                      onValueChange={(value) =>
                        onPatchSource(source.id, { collectionMode: value as MatterCollectionMode })
                      }
                    >
                      <SelectTrigger
                        size="sm"
                        aria-label={`${source.name} 收集范围`}
                        className="h-7 w-36 bg-background text-xs"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {MATTER_COLLECTION_MODE_OPTIONS.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  <div className="flex shrink-0 items-center gap-3">
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                      <Switch
                        checked={source.scheduled}
                        onCheckedChange={(checked) =>
                          onPatchSource(source.id, { scheduled: checked })
                        }
                      />
                      定时读取
                    </label>
                    {source.kind === 'group' ? (
                      <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                        <Switch
                          checked={source.realtime}
                          onCheckedChange={(checked) =>
                            onPatchSource(source.id, { realtime: checked })
                          }
                        />
                        实时 @ 我
                      </label>
                    ) : null}
                  </div>
                </div>
              </div>
            )
          })
        ) : (
          <p className="px-4 py-6 text-center text-xs text-muted-foreground">
            暂无检测来源，在上方添加待办、群聊或私聊。
          </p>
        )}
      </div>
    </section>
  )
}
