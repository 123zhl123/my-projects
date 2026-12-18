import { Badge } from '@/components/ui/badge'
import {
  formatMatterTodoTime,
  type MatterTodo
} from '../../../../../shared/work-items/matter-todo-source'

export function MatterTodoStatus({ todo }: { todo: MatterTodo }): React.JSX.Element {
  return (
    <section
      aria-label="待办最新状态"
      className="space-y-2 rounded-lg border border-border bg-muted/30 px-3.5 py-3 text-xs text-foreground"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">蚂蚁钉待办</span>
        <Badge variant="secondary">{todo.isDone ? '已完成' : '未完成'}</Badge>
        <span className="text-muted-foreground">截止 {formatMatterTodoTime(todo.dueAt)}</span>
      </div>
      <p className="text-muted-foreground">
        执行人：{todo.executors.join('、') || '未提供'} · 创建人：{todo.creator || '未提供'}
      </p>
      <p className="text-2xs text-muted-foreground">
        同步来源状态，不会在钉钉中完成或修改待办；确认归档仅整理本地邮箱。
      </p>
    </section>
  )
}
