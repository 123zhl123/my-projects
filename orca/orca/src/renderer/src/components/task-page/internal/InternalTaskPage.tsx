import { useMemo, useRef, useState } from 'react'
import { ArrowLeft, ExternalLink, Loader2, RefreshCw, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useAppStore } from '@/store'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { activateAndRevealWorktree } from '@/lib/workspace/activation/worktree-activation'
import {
  EVOBASE_DIMA_PROJECT,
  type InternalTask,
  type InternalTaskProvider,
  type InternalTaskRole
} from '../../../../../shared/work-items/internal-task-types'
import { useInternalTaskList } from './use-internal-task-list'

const roleOptions = [
  ['related', '与我有关'],
  ['assigned', '我负责的'],
  ['created', '我创建的']
] as const
const statusLabel: Record<string, string> = { opened: '开放', closed: '已关闭', merged: '已合并' }

export function InternalTaskPage({
  provider
}: {
  provider: InternalTaskProvider
}): React.JSX.Element {
  const repos = useAppStore((state) => state.repos)
  const [role, setRole] = useState<InternalTaskRole>('related')
  const [kind, setKind] = useState<'issue' | 'pr'>('pr')
  const [includeClosed, setIncludeClosed] = useState(false)
  const [repoId, setRepoId] = useState('all')
  const [query, setQuery] = useState('')
  const [detail, setDetail] = useState<InternalTask | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)
  const detailGeneration = useRef(0)
  const repoKey = repos.map((repo) => `${repo.id}:${repo.path}`).join('|')
  const { result, loading, error, refresh, loadMore } = useInternalTaskList(
    {
      provider,
      role,
      kind,
      includeClosed,
      ...(repoId !== 'all' ? { repoIds: [repoId] } : {})
    },
    repoKey
  )
  const items = useMemo(
    () =>
      (result?.items ?? [])
        .filter((item) =>
          `${item.identifier} ${item.title} ${item.project}`
            .toLowerCase()
            .includes(query.trim().toLowerCase())
        )
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [query, result]
  )

  const openDetail = async (item: InternalTask): Promise<void> => {
    const current = ++detailGeneration.current
    setDetail(item)
    setDetailError(null)
    setDetailLoading(true)
    try {
      const loaded = await window.api.internalTasks.detail(item)
      if (current === detailGeneration.current) {
        setDetail(loaded)
      }
    } catch (failure) {
      if (current === detailGeneration.current) {
        setDetailError(failure instanceof Error ? failure.message : '详情读取失败')
      }
    } finally {
      if (current === detailGeneration.current) {
        setDetailLoading(false)
      }
    }
  }
  const openWorkspace = (item: InternalTask): void => {
    const state = useAppStore.getState()
    const existing = state
      .allWorktrees()
      .find(
        (worktree) =>
          !worktree.isArchived &&
          (worktree.linkedWorkItem?.url === item.url ||
            worktree.linkedItems?.some((link) => link.url === item.url))
      )
    if (existing) {
      activateAndRevealWorktree(existing.id, { navigationIntent: 'user-open' })
      return
    }
    state.openModal('new-workspace-composer', {
      prefilledName: item.title,
      initialRepoId: item.repoId,
      linkedWorkItem: {
        provider: item.provider,
        type: item.type,
        number: item.number,
        identifier: item.identifier,
        title: item.title,
        url: item.url,
        ...(item.repoId ? { repoId: item.repoId } : {})
      },
      telemetrySource: 'sidebar'
    })
  }

  if (detail) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto px-5 py-4 md:px-8">
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              detailGeneration.current++
              setDetail(null)
            }}
          >
            <ArrowLeft className="size-4" />
            返回列表
          </Button>
          <Badge variant="secondary">{statusLabel[detail.status] ?? detail.status}</Badge>
          <span className="text-xs text-muted-foreground">
            {detail.project} · {detail.identifier}
          </span>
        </div>
        <h1 className="text-lg font-semibold">{detail.title}</h1>
        <div className="flex gap-2">
          <Button onClick={() => openWorkspace(detail)}>打开或创建工作区</Button>
          <Button variant="outline" onClick={(event) => openAppHttpLink(detail.url, { event })}>
            <ExternalLink className="size-4" />在 {provider === 'dima' ? 'Dima' : 'AntCode'} 打开
          </Button>
        </div>
        {detailError ? (
          <div role="alert" className="flex items-center gap-3 text-sm text-destructive">
            {detailError}
            <Button variant="outline" size="sm" onClick={() => void openDetail(detail)}>
              重试
            </Button>
          </div>
        ) : null}
        {detailLoading ? (
          <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            正在读取详情…
          </div>
        ) : null}
        <div className="whitespace-pre-wrap break-words rounded-md border border-border p-4 text-sm">
          {detail.description || (!detailLoading ? '暂无描述' : '')}
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-5 pt-4 pb-5 md:px-8">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>
          {provider === 'dima'
            ? `${EVOBASE_DIMA_PROJECT.name}${result?.account ? ` · ${result.account}` : ''}`
            : `工作区项目 · ${result?.projects.length ?? 0} 个 AntCode 仓库`}
        </span>
        <span>已加载 {result?.items.length ?? 0} 项</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {provider === 'dima' ? (
          roleOptions.map(([value, label]) => (
            <Button
              key={value}
              size="sm"
              variant={role === value ? 'secondary' : 'outline'}
              onClick={() => setRole(value)}
              aria-pressed={role === value}
            >
              {label}
            </Button>
          ))
        ) : (
          <>
            {(['pr', 'issue'] as const).map((value) => (
              <Button
                key={value}
                size="sm"
                variant={kind === value ? 'secondary' : 'outline'}
                onClick={() => setKind(value)}
                aria-pressed={kind === value}
              >
                {value === 'pr' ? 'PR' : 'Issue'}
              </Button>
            ))}
            <Select value={repoId} onValueChange={setRepoId}>
              <SelectTrigger className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">所有工作区项目</SelectItem>
                {result?.projects.map((project) => (
                  <SelectItem key={project.repoId} value={project.repoId}>
                    {project.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        )}
        <Button
          size="sm"
          variant={includeClosed ? 'secondary' : 'outline'}
          onClick={() => setIncludeClosed(!includeClosed)}
          aria-pressed={includeClosed}
        >
          {includeClosed ? '全部状态' : '未完成'}
        </Button>
        <Button variant="outline" size="sm" disabled={loading} onClick={() => void refresh()}>
          <RefreshCw className={loading ? 'size-4 animate-spin' : 'size-4'} />
          刷新
        </Button>
      </div>
      <div className="relative">
        <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="筛选已加载任务的标题、编号或项目"
          className="pl-9"
        />
      </div>
      {error ? (
        <div role="alert" className="flex items-center gap-3 text-sm text-destructive">
          {error}
          <Button variant="outline" size="sm" disabled={loading} onClick={() => void refresh()}>
            重试
          </Button>
        </div>
      ) : null}
      {result?.errors.map((failure) => (
        <div
          key={failure}
          role="alert"
          className="flex items-center gap-3 text-sm text-destructive"
        >
          {failure}
          <Button variant="outline" size="sm" disabled={loading} onClick={() => void refresh()}>
            重试
          </Button>
        </div>
      ))}
      <div className="workbench-table min-h-0 overflow-auto rounded-xl border border-border bg-background scrollbar-sleek">
        <table className="w-full text-left text-sm">
          <thead className="workbench-table-header sticky top-0 z-10 text-[13px] font-semibold text-foreground">
            <tr>
              <th className="px-4 py-3">编号</th>
              <th className="px-4 py-3">标题／项目</th>
              <th className="px-4 py-3">处理人</th>
              <th className="px-4 py-3">状态</th>
              <th className="px-4 py-3">更新时间</th>
              <th className="px-4 py-3">工作区</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr
                key={`${item.project}:${item.id}`}
                className="workbench-table-row border-t border-border hover:bg-accent"
              >
                <td className="px-4 py-3 font-mono text-xs">{item.identifier}</td>
                <td className="px-4 py-3">
                  <button
                    className="text-left font-medium hover:underline"
                    onClick={() => void openDetail(item)}
                  >
                    {item.title}
                  </button>
                  <div className="mt-1 text-xs text-muted-foreground">{item.project}</div>
                </td>
                <td className="px-4 py-3">{item.assignees.join('、') || '—'}</td>
                <td className="px-4 py-3">
                  <Badge variant="secondary">{statusLabel[item.status] ?? item.status}</Badge>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                  {item.updatedAt.slice(0, 10) || '—'}
                </td>
                <td className="px-4 py-3">
                  <Button variant="outline" size="sm" onClick={() => openWorkspace(item)}>
                    打开／创建
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && !error && !result?.errors.length && items.length === 0 ? (
          <div className="p-6 text-sm text-muted-foreground">
            {provider === 'antcode' && !result?.projects.length
              ? '工作区项目中没有可识别的本机 AntCode 仓库。添加仓库项目后刷新。'
              : query
                ? '已加载任务中没有匹配项。'
                : '当前筛选下没有任务。'}
          </div>
        ) : null}
        {loading ? (
          <div role="status" className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            正在读取任务…
          </div>
        ) : null}
      </div>
      {result?.hasMore ? (
        <Button
          className="self-center"
          variant="outline"
          disabled={loading}
          onClick={() => void loadMore()}
        >
          加载更多
        </Button>
      ) : null}
    </div>
  )
}
