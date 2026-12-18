import { useState } from 'react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import {
  defaultMatterTodoSource,
  type MatterTodo
} from '../../../../../shared/work-items/matter-todo-source'
import type { MatterSource } from '../../../../../shared/work-items/matter-collection-types'
import { MatterSourcesListSection } from './MatterSourcesListSection'
import { MatterTodoStatus } from './MatterTodoStatus'

function SourceFixture(): React.JSX.Element {
  const [sources, setSources] = useState<MatterSource[]>([
    { ...defaultMatterTodoSource(), lastSuccessAt: 1796368800000 },
    { id: 'group', name: 'EvoBase 建设开发群', kind: 'group', scheduled: true, realtime: true }
  ])
  const [kind, setKind] = useState<MatterSource['kind']>('group')
  const [query, setQuery] = useState('')
  return (
    <TooltipProvider>
      <div className="mx-auto w-full max-w-[560px] space-y-5 rounded-xl border border-border bg-background p-6 text-foreground shadow-floating">
        <header className="space-y-2">
          <h2 className="text-base font-semibold">管理检测来源</h2>
          <p className="text-xs text-muted-foreground">配置群聊、私聊与蚂蚁钉待办来源。</p>
        </header>
        <MatterSourcesListSection
          sources={sources}
          kind={kind}
          query={query}
          results={kind === 'todo' ? [defaultMatterTodoSource()] : []}
          busy={false}
          onKindChange={setKind}
          onQueryChange={setQuery}
          onSearch={() => {}}
          onAddSource={(source) => setSources((previous) => [...previous, source])}
          onPatchSource={(id, patch) =>
            setSources((previous) =>
              previous.map((source) => (source.id === id ? { ...source, ...patch } : source))
            )
          }
          onRemoveSource={(id) =>
            setSources((previous) => previous.filter((source) => source.id !== id))
          }
        />
      </div>
    </TooltipProvider>
  )
}

const todo: MatterTodo = {
  taskId: 'sample-task',
  subject: '核对生产任务执行环境',
  description: '检查生产任务的运行环境及验收记录。',
  isDone: false,
  creator: '创建人',
  executors: ['当前用户'],
  dueAt: 1796400000000,
  original: {}
}

function MailFixture({ done = false }: { done?: boolean }): React.JSX.Element {
  return (
    <div className="mx-auto w-full max-w-[640px] space-y-5 rounded-xl border border-border bg-background p-6 text-foreground">
      <h2 className="text-lg font-semibold">核对生产任务执行环境</h2>
      <MatterTodoStatus todo={{ ...todo, isDone: done }} />
      <p className="text-sm leading-relaxed">
        检查生产任务的运行环境及验收记录。一条待办对应一封邮件，编辑和归档仅影响本地邮箱。
      </p>
      <section className="space-y-2">
        <h3 className="text-sm font-medium">原始待办记录</h3>
        <pre className="scrollbar-sleek overflow-auto rounded-lg border border-border bg-muted/30 p-3 text-xs text-foreground">
          {JSON.stringify(
            {
              taskId: todo.taskId,
              subject: todo.subject,
              description: todo.description,
              isDone: done,
              dueTime: todo.dueAt
            },
            null,
            2
          )}
        </pre>
      </section>
    </div>
  )
}

export const sources = defineFixture({ width: 640, render: () => <SourceFixture /> })
export const pending = defineFixture({ width: 720, render: () => <MailFixture /> })
export const completed = defineFixture({ width: 720, render: () => <MailFixture done /> })
