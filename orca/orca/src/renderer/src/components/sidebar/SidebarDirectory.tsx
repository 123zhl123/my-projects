import type { ComponentType, ReactNode } from 'react'
import { ChevronRight, Folder, FolderOpen } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'

export const SIDEBAR_DIRECTORY_PAGE_SIZE = 5

export function SidebarDirectoryHeader({
  name,
  expanded,
  onToggle,
  icon: Icon,
  leading,
  actions,
  dragHandle = false
}: {
  name: ReactNode
  expanded: boolean
  onToggle: () => void
  icon?: ComponentType<{ className?: string }>
  leading?: ReactNode
  actions?: ReactNode
  dragHandle?: boolean
}): React.JSX.Element {
  const Glyph = Icon ?? (expanded ? FolderOpen : Folder)
  return (
    <div
      role="button"
      tabIndex={0}
      aria-expanded={expanded}
      data-sidebar-directory-header=""
      data-project-group-header-drag-handle={dragHandle ? '' : undefined}
      className="sidebar-directory-label group group/directory relative flex h-8 min-w-0 cursor-pointer select-none items-center gap-2 rounded-lg px-2 text-[13px] text-sidebar-foreground outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring"
      onClick={(event) => {
        if (
          event.target instanceof Element &&
          event.target.closest('input, [contenteditable="true"]')
        ) {
          return
        }
        onToggle()
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) {
          return
        }
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onToggle()
        }
      }}
    >
      <span
        className={cn(
          'relative flex shrink-0 items-center justify-center text-sidebar-foreground',
          leading ? 'size-5' : 'size-4'
        )}
      >
        {leading ? (
          <span className="flex size-5 items-center justify-center group-hover/directory:hidden">
            {leading}
          </span>
        ) : (
          <Glyph className="size-4 group-hover/directory:hidden" />
        )}
        <ChevronRight
          className={cn('hidden size-4 group-hover/directory:block', expanded && 'rotate-90')}
        />
      </span>
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {actions ? (
        <span
          className="flex shrink-0 items-center gap-0.5"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          {actions}
        </span>
      ) : null}
    </div>
  )
}

export function SidebarDirectoryMore({ onClick }: { onClick: () => void }): React.JSX.Element {
  const t = useTranslate()
  return (
    <button
      type="button"
      className="flex h-8 w-full items-center rounded-lg px-2 text-left text-[13px] text-muted-foreground outline-none hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
      onClick={onClick}
    >
      {t('sidebar.directory.showMore', '展开显示')}
    </button>
  )
}
