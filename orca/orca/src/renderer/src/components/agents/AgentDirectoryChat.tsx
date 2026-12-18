import { useState } from 'react'
import { Ellipsis, Pencil, Trash2 } from 'lucide-react'
import { useAppStore } from '@/store'
import { selectFrontTab } from '@/store/slices/tabs/active-tab-selection'
import { activateAiVaultStructuredSession } from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import { useDeleteOrcaChat } from '@/lib/agent-session/chat-deletion/orca-chat-delete'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { Button } from '@/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { SidebarChatRenameDialog } from '@/components/sidebar/SidebarChatRenameDialog'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { LightweightAgentChat } from '../../../../shared/agent-session/lightweight-agents'
import type { StructuredAgentSessionStatusFeedOwner } from '@/runtime/native-chat/status/structured-agent-session-status-feed'
import { LIGHTWEIGHT_AGENT_TARGET } from './use-lightweight-agent-chats'
import { useAgentChatActivity } from './use-agent-chat-activity'
import { AgentChatStatus } from './AgentChatStatus'

export function AgentDirectoryChat({
  chat,
  feed,
  refresh,
  onOpen
}: {
  chat: LightweightAgentChat
  feed: StructuredAgentSessionStatusFeedOwner
  refresh: () => Promise<void>
  onOpen: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const current = useAppStore(
    (s) => s.activeView === 'terminal' && selectFrontTab(s)?.entityId === chat.sessionId
  )
  const activity = useAgentChatActivity([chat], feed)
  const deleteChat = useDeleteOrcaChat()
  const [renaming, setRenaming] = useState(false)
  const open = (): void => {
    void activateAiVaultStructuredSession({
      structuredSession: { workspaceId: chat.workspaceId, sessionId: chat.sessionId },
      agent: chat.agent
    })
    onOpen()
  }
  const rename = async (name: string): Promise<void> => {
    await callRuntimeRpc(LIGHTWEIGHT_AGENT_TARGET, 'agentSession.rename', {
      sessionId: chat.sessionId,
      name
    })
    await refresh()
  }
  const items = (kind: 'context' | 'dropdown'): React.JSX.Element => {
    const Item = kind === 'context' ? ContextMenuItem : DropdownMenuItem
    return (
      <>
        <Item onSelect={() => setRenaming(true)}>
          <Pencil className="size-3.5" />
          {t('agents.rename', 'Rename chat')}
        </Item>
        <Item
          variant="destructive"
          onSelect={() =>
            void deleteChat({ hostId: 'local', sessionId: chat.sessionId }).then(
              async (deleted) => {
                if (deleted) {
                  await refresh()
                }
              }
            )
          }
        >
          <Trash2 className="size-3.5" />
          {t('agents.delete', 'Delete chat')}
        </Item>
      </>
    )
  }
  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div
            role="button"
            tabIndex={0}
            data-agent-chat={chat.sessionId}
            data-unread={activity.unread ? 'true' : undefined}
            data-current={current ? 'true' : undefined}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'group/bot-chat flex h-8 min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2 text-left text-[13px] text-sidebar-foreground outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring',
              current && 'bg-sidebar-accent',
              activity.unread && 'font-medium'
            )}
            onClick={open}
            onKeyDown={(event) => {
              if (
                event.target === event.currentTarget &&
                (event.key === 'Enter' || event.key === ' ')
              ) {
                event.preventDefault()
                open()
              }
            }}
          >
            <span className="min-w-0 flex-1 truncate">{chat.title}</span>
            <AgentChatStatus status={activity.status} />
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t('agents.chatActions', 'Chat actions')}
                  onClick={(event) => event.stopPropagation()}
                  onKeyDown={(event) => event.stopPropagation()}
                >
                  <Ellipsis className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                onClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => event.stopPropagation()}
              >
                {items('dropdown')}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent>{items('context')}</ContextMenuContent>
      </ContextMenu>
      <SidebarChatRenameDialog
        open={renaming}
        onOpenChange={setRenaming}
        initialTitle={chat.title}
        dialogTitle={t('agents.rename', 'Rename chat')}
        onSubmit={rename}
        failureMessage={t('agents.renameFailed', 'Could not rename chat. Try again.')}
      />
    </>
  )
}
