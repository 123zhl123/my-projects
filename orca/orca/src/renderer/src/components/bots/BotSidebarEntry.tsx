import React, { useEffect, useState } from 'react'
import { Loader2, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { activateAiVaultStructuredSession } from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import { startBotSession } from '@/lib/bot-catalog'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store'
import { useBotHostOffline } from '@/lib/bot-host-views'
import type { Bot } from '../../../../shared/bot-types'
import type { FolderWorkspace } from '../../../../shared/folder-workspaces/folder-workspace-types'
import { getLineageGroupKey } from '../../../../shared/sidebar-list/sections/group-keys'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { ROOT_PROJECT_GROUP_HEADER_BUCKET } from '@/components/sidebar/worktree-list/drag/project-group-header-drop'
import { BotRow } from './BotRow'
import { BotDirectoryChats } from './BotDirectoryChats'
import { botErrorMessage } from './bot-presentation'
import { botSidebarEntryKey } from './bot-sidebar-entry-keys'
import { setBotSidebarChildren } from './bot-sidebar-child-presence'

export const BOT_WORKSPACE_LINE_INDENT = 19

export type BotSidebarEntryDrag = {
  index: number
  dragging: boolean
  settling: boolean
  offset: number
  onPointerDown: (event: React.PointerEvent<HTMLElement>) => void
}

export function BotSidebarEntry({
  bot,
  home,
  isActive,
  onOpen,
  drag
}: {
  bot: Bot
  home: FolderWorkspace
  isActive: boolean
  onOpen: () => void
  drag?: BotSidebarEntryDrag
}): React.JSX.Element {
  const t = useTranslate()
  const offline = useBotHostOffline(bot.hostId)
  const groupKey = getLineageGroupKey(folderWorkspaceKey(home.id))
  const folded = useAppStore((state) => state.collapsedGroups.has(groupKey))
  const toggleCollapsedGroup = useAppStore((state) => state.toggleCollapsedGroup)
  const [creating, setCreating] = useState(false)
  const [createdChatId, setCreatedChatId] = useState<string | null>(null)
  const entryKey = botSidebarEntryKey(bot)
  useEffect(() => {
    setBotSidebarChildren(entryKey, { available: !offline, chats: true })
  }, [entryKey, offline])
  const newChatLabel = t('bots.newChatWith', 'New chat with {{name}}', { name: bot.name })
  const createChat = async (): Promise<void> => {
    if (creating || offline) {
      return
    }
    setCreating(true)
    if (folded) {
      toggleCollapsedGroup(groupKey)
    }
    try {
      const sessionId = await startBotSession(bot, { agent: bot.agent })
      setCreatedChatId(sessionId)
      await activateAiVaultStructuredSession({
        structuredSession: { workspaceId: folderWorkspaceKey(home.id), sessionId }
      })
      onOpen()
    } catch (error) {
      toast.error(botErrorMessage(error))
    } finally {
      setCreating(false)
    }
  }
  return (
    <BotSidebarDragFrame id={entryKey} drag={offline ? undefined : drag}>
      <div className="pb-0.5" data-bot-directory={entryKey}>
        <BotRow
          bot={bot}
          home={home}
          isActive={isActive}
          onOpen={onOpen}
          dragHandle={!!drag && !offline}
          directory={{
            expanded: !folded,
            onToggle: () => toggleCollapsedGroup(groupKey),
            actions: (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={newChatLabel}
                    data-bot-directory-new-chat={bot.id}
                    disabled={creating || offline}
                    onClick={() => void createChat()}
                  >
                    {creating ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Plus className="size-3.5" />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">{newChatLabel}</TooltipContent>
              </Tooltip>
            )
          }}
        />
        {!folded && !offline ? (
          <BotDirectoryChats bot={bot} createdChatId={createdChatId} onOpen={onOpen} />
        ) : null}
      </div>
    </BotSidebarDragFrame>
  )
}

/** One entry of the Bots section's reorder, a bot's or a group's; the drag measures this frame. */
export function BotSidebarDragFrame({
  id,
  drag,
  children
}: {
  id: string
  drag: BotSidebarEntryDrag | undefined
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div
      className={cn(
        'flex flex-col',
        // The floating copy is the affordance, as for a dragged workspace row.
        drag?.dragging && 'pointer-events-none opacity-0'
      )}
      data-bot-sidebar-entry={id}
      data-project-group-header-id={drag ? id : undefined}
      data-project-group-header-index={drag?.index}
      data-project-group-header-bucket={drag ? ROOT_PROJECT_GROUP_HEADER_BUCKET : undefined}
      onPointerDown={drag?.onPointerDown}
    >
      {/* Only the content slides, so the drag keeps measuring the frame where it stands. */}
      <div
        className={cn(
          'flex flex-col',
          drag?.settling && 'transition-transform duration-150 ease-out will-change-transform'
        )}
        style={drag?.offset ? { transform: `translateY(${drag.offset}px)` } : undefined}
      >
        {children}
      </div>
    </div>
  )
}
