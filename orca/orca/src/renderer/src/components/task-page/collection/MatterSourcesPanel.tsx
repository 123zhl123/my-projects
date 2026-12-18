import { useState } from 'react'
import { AlertCircle, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import {
  DEFAULT_MATTER_COLLECTION_AGENT_ID,
  DEFAULT_MATTER_COLLECTION_MODEL,
  MATTER_COLLECTION_ANTIGRAVITY_MODELS,
  defaultMatterCollectionModelForAgent,
  normalizeMatterCollectionModelId,
  type MatterCollectionAgentId,
  type MatterCollectionConfig,
  type MatterSource
} from '../../../../../shared/work-items/matter-collection-types'
import { MatterSourcesListSection } from './MatterSourcesListSection'
import { defaultMatterTodoSource } from '../../../../../shared/work-items/matter-todo-source'

export function MatterSourcesPanel({
  open,
  config,
  onSaved,
  onClose
}: {
  open: boolean
  config: MatterCollectionConfig
  onSaved: () => void
  onClose: () => void
}): React.JSX.Element {
  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onClose()
        }
      }}
    >
      <SheetContent side="right" className="w-full p-0 sm:max-w-[560px]" aria-label="管理检测来源">
        {open ? (
          <MatterSourcesSheetBody config={config} onSaved={onSaved} onClose={onClose} />
        ) : null}
      </SheetContent>
    </Sheet>
  )
}

function MatterSourcesSheetBody({
  config,
  onSaved,
  onClose
}: {
  config: MatterCollectionConfig
  onSaved: () => void
  onClose: () => void
}): React.JSX.Element {
  const [draft, setDraft] = useState<MatterCollectionConfig>(() => {
    const agentId = config.agentId ?? DEFAULT_MATTER_COLLECTION_AGENT_ID
    return {
      ...config,
      agentId,
      model: normalizeMatterCollectionModelId(agentId, config.model)
    }
  })
  const [kind, setKind] = useState<MatterSource['kind']>('group')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<MatterSource[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const selectedAgentId: MatterCollectionAgentId =
    draft.agentId ?? DEFAULT_MATTER_COLLECTION_AGENT_ID
  const selectedAntigravityModel = normalizeMatterCollectionModelId(
    'antigravity',
    draft.model || DEFAULT_MATTER_COLLECTION_MODEL
  )
  const antigravityModelOptions = MATTER_COLLECTION_ANTIGRAVITY_MODELS.some(
    (entry) => entry.id === selectedAntigravityModel
  )
    ? MATTER_COLLECTION_ANTIGRAVITY_MODELS
    : [
        { id: selectedAntigravityModel, label: selectedAntigravityModel },
        ...MATTER_COLLECTION_ANTIGRAVITY_MODELS
      ]

  const run = async (action: () => Promise<void>): Promise<void> => {
    if (busy) {
      return
    }
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '操作失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <SheetHeader className="shrink-0 border-b border-border px-6 py-4 pr-12">
        <SheetTitle>管理检测来源</SheetTitle>
        <SheetDescription>
          配置群聊、私聊与蚂蚁钉待办来源、本人身份及自动检测策略。
        </SheetDescription>
      </SheetHeader>

      <div className="scrollbar-sleek min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
        <MatterSourcesListSection
          sources={draft.sources}
          kind={kind}
          query={query}
          results={results}
          busy={busy}
          onKindChange={(nextKind) => {
            setKind(nextKind)
            setResults(nextKind === 'todo' ? [defaultMatterTodoSource()] : [])
          }}
          onQueryChange={setQuery}
          onSearch={() =>
            void run(async () => {
              if (kind === 'todo') {
                setResults([defaultMatterTodoSource()])
                return
              }
              if (draft.profile !== config.profile) {
                throw new Error('请先保存账号，再搜索该账号下的来源')
              }
              setResults(await window.api.matterCollection.searchSources(kind, query))
            })
          }
          onAddSource={(source) =>
            setDraft((previous) => ({ ...previous, sources: [...previous.sources, source] }))
          }
          onPatchSource={(id, patch) =>
            setDraft((previous) => ({
              ...previous,
              sources: previous.sources.map((source) =>
                source.id === id ? { ...source, ...patch } : source
              )
            }))
          }
          onRemoveSource={(id) =>
            setDraft((previous) => ({
              ...previous,
              sources: previous.sources.filter((item) => item.id !== id)
            }))
          }
        />

        <section className="space-y-3 border-t border-border pt-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            账号与身份
          </h3>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="matter-profile" variant="dialog-field">
                钉钉账号
              </Label>
              <div className="flex gap-2">
                <Input
                  id="matter-profile"
                  className="h-8 flex-1 font-mono text-xs"
                  value={draft.profile}
                  onChange={(event) => setDraft({ ...draft, profile: event.target.value })}
                  placeholder="corpId:userId"
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const account = await window.api.matterCollection.account()
                      setDraft((previous) => ({
                        ...previous,
                        profile: account.profile,
                        identity: previous.identity || account.identity
                      }))
                    })
                  }
                >
                  读取当前账号
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="matter-identity" variant="dialog-field">
                本人姓名、花名与群内称呼
              </Label>
              <Textarea
                id="matter-identity"
                rows={2}
                className="text-[13px]"
                value={draft.identity}
                onChange={(event) => setDraft({ ...draft, identity: event.target.value })}
                placeholder="例如：周洪立，花名初离。只收集明确与我有关的工作和提醒。"
              />
            </div>
          </div>
        </section>

        <section className="space-y-3 border-t border-border pt-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            检测频率与识别模型
          </h3>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label variant="dialog-field">检测频率</Label>
              <Select
                value={String(draft.intervalMinutes)}
                onValueChange={(value) => setDraft({ ...draft, intervalMinutes: Number(value) })}
              >
                <SelectTrigger size="sm" density="compact" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[5, 15, 30, 60, 120, 1440].map((minutes) => (
                    <SelectItem key={minutes} value={String(minutes)}>
                      {minutes === 1440 ? '每天' : `每 ${minutes} 分钟`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="matter-start-at" variant="dialog-field">
                首次回看时间
              </Label>
              <Input
                id="matter-start-at"
                type="datetime-local"
                className="h-8 text-xs tabular-nums"
                value={toLocalInput(draft.startAt)}
                onChange={(event) => {
                  const value = Date.parse(event.target.value)
                  if (Number.isFinite(value)) {
                    setDraft({ ...draft, startAt: value })
                  }
                }}
              />
              <p className="text-2xs text-muted-foreground">退出或睡眠恢复后自动补读遗漏时段。</p>
            </div>

            <div className="space-y-1.5">
              <Label variant="dialog-field">事项识别与修改 Agent</Label>
              <Select
                value={selectedAgentId}
                onValueChange={(value) => {
                  const nextAgentId = value as MatterCollectionAgentId
                  setDraft({
                    ...draft,
                    agentId: nextAgentId,
                    model: defaultMatterCollectionModelForAgent(nextAgentId)
                  })
                }}
              >
                <SelectTrigger
                  size="sm"
                  density="compact"
                  className="w-full"
                  aria-label="事项识别与修改 Agent"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="antigravity">Antigravity</SelectItem>
                  <SelectItem value="codex">Codex</SelectItem>
                  <SelectItem value="claude">Claude Code</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="matter-model" variant="dialog-field">
                {selectedAgentId === 'antigravity' ? '总结模型' : '模型（可选）'}
              </Label>
              {selectedAgentId === 'antigravity' ? (
                <Select
                  value={selectedAntigravityModel}
                  onValueChange={(value) => setDraft({ ...draft, model: value })}
                >
                  <SelectTrigger
                    id="matter-model"
                    size="sm"
                    density="compact"
                    className="w-full"
                    aria-label="总结模型"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {antigravityModelOptions.map((option) => (
                      <SelectItem key={option.id} value={option.id}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  id="matter-model"
                  className="h-8 text-[13px]"
                  value={draft.model ?? ''}
                  onChange={(event) => setDraft({ ...draft, model: event.target.value })}
                  placeholder="留空使用该 Agent 默认模型"
                />
              )}
              <p className="text-2xs text-muted-foreground">
                {selectedAgentId === 'antigravity'
                  ? '默认使用 Gemini 4 Hydrogen (High) 进行邮箱事项总结、重新整理与对话修改。'
                  : '用于自动总结、重新整理与「与 Agent 对话修改」。'}
              </p>
            </div>
          </div>
        </section>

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

      <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-background/90 px-6 py-3.5">
        <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
          <Switch
            checked={draft.enabled}
            onCheckedChange={(enabled) => setDraft({ ...draft, enabled })}
          />
          启用自动收集
        </label>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await window.api.matterCollection.configure(draft)
                onSaved()
              })
            }
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
            保存设置
          </Button>
        </div>
      </footer>
    </div>
  )
}

function toLocalInput(timestamp: number): string {
  const date = new Date(timestamp)
  return new Date(timestamp - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
