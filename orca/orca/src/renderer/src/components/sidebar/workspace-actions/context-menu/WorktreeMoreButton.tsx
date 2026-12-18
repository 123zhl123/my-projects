import { createContext, useContext } from 'react'
import { Ellipsis } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'

export const WorktreeMenuTrigger = createContext<
  ((event: React.MouseEvent<HTMLElement>) => void) | null
>(null)

export function WorktreeMoreButton(): React.JSX.Element | null {
  const open = useContext(WorktreeMenuTrigger)
  const t = useTranslate()
  if (!open) {
    return null
  }
  const label = t('navigationMenus.workspaceActions', 'Workspace actions')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          data-worktree-more=""
          aria-label={label}
          aria-haspopup="menu"
          className="relative ml-1 shrink-0"
          onPointerDown={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation()
            open(event)
          }}
        >
          <Ellipsis className="size-3.5" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
