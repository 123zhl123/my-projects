import { useState } from 'react'
import { Ellipsis, FolderOpen, Loader2, Plus, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import {
  SidebarDirectoryHeader,
  SidebarDirectoryMore,
  SIDEBAR_DIRECTORY_PAGE_SIZE
} from '@/components/sidebar/SidebarDirectory'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import { selectFrontTab } from '@/store/slices/tabs/active-tab-selection'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { activateAiVaultStructuredSession } from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import { cn } from '@/lib/class-names'
import {
  LIGHTWEIGHT_AGENT_NAMES,
  type LightweightAgent,
  type LightweightAgentChat
} from '../../../../shared/agent-session/lightweight-agents'
import type { AgentSessionAgentAvailability } from '../../../../shared/agent-session/agent-discovery/agent-session-agent-availability'
import type { StructuredAgentSessionStatusFeedOwner } from '@/runtime/native-chat/status/structured-agent-session-status-feed'
import { LIGHTWEIGHT_AGENT_TARGET } from './use-lightweight-agent-chats'
import { AgentDirectoryChat } from './AgentDirectoryChat'
import { AgentDirectoryLabel } from './AgentDirectoryLabel'

const ENGINE_ICONS = {
  codex: ({ className }: { className?: string }) => (
    <AgentIcon agent="codex" size={16} className={className} />
  ),
  cfuse: ({ className }: { className?: string }) => (
    <AgentIcon agent="claude" size={16} className={className} />
  ),
  antigravity: ({ className }: { className?: string }) => (
    <AgentIcon agent="antigravity" size={16} className={className} />
  )
}

export function AgentDirectoryEntry({
  agent,
  chats,
  directory,
  availability,
  refresh,
  feed,
  onOpen
}: {
  agent: LightweightAgent
  chats: LightweightAgentChat[]
  directory: string
  availability: AgentSessionAgentAvailability | undefined
  refresh: () => Promise<void>
  feed: StructuredAgentSessionStatusFeedOwner
  onOpen: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const name = LIGHTWEIGHT_AGENT_NAMES[agent]
  const key = `agent-directory:${agent}`
  const folded = useAppStore((s) => s.collapsedGroups.has(key))
  const toggle = useAppStore((s) => s.toggleCollapsedGroup)
  const [creating, setCreating] = useState(false)
  const [shown, setShown] = useState(SIDEBAR_DIRECTORY_PAGE_SIZE)
  const activeChatId = useAppStore((s) =>
    s.activeView === 'terminal' ? selectFrontTab(s)?.entityId : null
  )
  const activeIndex = chats.findIndex((chat) => chat.sessionId === activeChatId)
  const visibleCount = Math.max(
    shown,
    Math.ceil((activeIndex + 1) / SIDEBAR_DIRECTORY_PAGE_SIZE) * SIDEBAR_DIRECTORY_PAGE_SIZE
  )
  const [editingDirectory, setEditingDirectory] = useState(false)
  const [draftDirectory, setDraftDirectory] = useState('')
  const [saving, setSaving] = useState(false)
  const [directoryError, setDirectoryError] = useState<string | null>(null)
  const unavailable =
    availability?.state === 'refused' ||
    availability?.chatProgram === 'missing' ||
    availability?.chatProgram === 'installable'
  const checking = !availability || availability.state === 'unknown'
  const disabled = unavailable || checking || creating
  const newLabel = t('agents.newChat', 'New {{name}} chat', { name })
  const create = async (): Promise<void> => {
    if (disabled) {
      return
    }
    setCreating(true)
    try {
      const chat = await callRuntimeRpc<LightweightAgentChat>(
        LIGHTWEIGHT_AGENT_TARGET,
        'lightweightAgents.create',
        { agent }
      )
      if (folded) {
        toggle(key)
      }
      await refresh()
      await useAppStore
        .getState()
        .fetchFolderWorkspaces({ runtimeEnvironmentId: null, throwOnError: true })
      await activateAiVaultStructuredSession({
        structuredSession: { workspaceId: chat.workspaceId, sessionId: chat.sessionId },
        agent
      })
      onOpen()
    } catch (error) {
      toast.error(
        t('agents.createFailed', 'Could not create chat: {{message}}', {
          message: error instanceof Error ? error.message : String(error)
        })
      )
    } finally {
      setCreating(false)
    }
  }
  const saveDirectory = async (value: string | null): Promise<void> => {
    setSaving(true)
    setDirectoryError(null)
    try {
      await callRuntimeRpc(LIGHTWEIGHT_AGENT_TARGET, 'lightweightAgents.directory', {
        agent,
        directory: value
      })
      await refresh()
      setEditingDirectory(false)
    } catch (error) {
      const message = t('agents.directoryFailed', 'Could not save directory: {{message}}', {
        message: error instanceof Error ? error.message : String(error)
      })
      setDirectoryError(message)
      toast.error(message)
    } finally {
      setSaving(false)
    }
  }
  return (
    <div data-agent-directory={agent} className="pb-0.5">
      <div className={cn(unavailable && 'opacity-60')}>
        <SidebarDirectoryHeader
          name={<AgentDirectoryLabel name={name} folded={folded} chats={chats} feed={feed} />}
          expanded={!folded}
          onToggle={() => toggle(key)}
          icon={ENGINE_ICONS[agent]}
          actions={
            <>
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={t('agents.actions', '{{name}} actions', { name })}
                  >
                    <Ellipsis className="size-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuItem disabled={disabled} onSelect={() => void create()}>
                    <Plus className="size-3.5" />
                    {newLabel}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => {
                      setDraftDirectory(directory)
                      setDirectoryError(null)
                      setEditingDirectory(true)
                    }}
                  >
                    <FolderOpen className="size-3.5" />
                    {t('agents.directory.set', 'Set default working directory')}
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={saving} onSelect={() => void saveDirectory(null)}>
                    <RotateCcw className="size-3.5" />
                    {t('agents.directory.reset', 'Reset default working directory')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={newLabel}
                      data-agent-new-chat={agent}
                      disabled={disabled}
                      onClick={() => void create()}
                    >
                      {creating ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Plus className="size-3.5" />
                      )}
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent>{newLabel}</TooltipContent>
              </Tooltip>
            </>
          }
        />
      </div>
      {unavailable ? (
        <p className="px-8 pb-1 text-xs text-muted-foreground">
          {t(
            'agents.unavailable',
            '{{name}} CLI is unavailable. Install it or check its startup settings.',
            { name }
          )}
        </p>
      ) : checking ? (
        <p className="px-8 pb-1 text-xs text-muted-foreground">
          {t('agents.checking', 'Checking CLI availability…')}
        </p>
      ) : null}
      {!folded ? (
        <div className="flex min-w-0 flex-col gap-0.5 pl-6" data-agent-directory-chats={agent}>
          {chats.slice(0, visibleCount).map((chat) => (
            <AgentDirectoryChat
              key={chat.sessionId}
              chat={chat}
              refresh={refresh}
              feed={feed}
              onOpen={onOpen}
            />
          ))}
          {visibleCount < chats.length ? (
            <SidebarDirectoryMore
              onClick={() => setShown(visibleCount + SIDEBAR_DIRECTORY_PAGE_SIZE)}
            />
          ) : null}
        </div>
      ) : null}
      <Dialog open={editingDirectory} onOpenChange={setEditingDirectory}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t('agents.directory.title', '{{name}} working directory', { name })}
            </DialogTitle>
            <DialogDescription>
              {t(
                'agents.directory.description',
                'New chats use this directory. Existing chats keep their original directory.'
              )}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              if (!saving && draftDirectory.trim()) {
                void saveDirectory(draftDirectory.trim())
              }
            }}
          >
            <Input
              autoFocus
              aria-label={t('agents.directory.path', 'Absolute directory path')}
              value={draftDirectory}
              onChange={(event) => setDraftDirectory(event.target.value)}
              aria-invalid={!!directoryError}
            />
            {directoryError ? (
              <p className="mt-2 text-xs text-destructive">{directoryError}</p>
            ) : null}
            <DialogFooter className="mt-4">
              <Button type="button" variant="ghost" onClick={() => setEditingDirectory(false)}>
                {t('agents.cancel', 'Cancel')}
              </Button>
              <Button type="submit" disabled={saving || !draftDirectory.trim()}>
                {t('agents.save', 'Save')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
