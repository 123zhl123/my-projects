import { SidebarSectionHeader } from '@/components/sidebar/SidebarSectionHeader'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import { AGENTS_GROUP_KEY } from '../../../../shared/sidebar-list/sections/group-keys'
import { LIGHTWEIGHT_AGENTS } from '../../../../shared/agent-session/lightweight-agents'
import { AgentDirectoryEntry } from './AgentDirectoryEntry'
import { useLightweightAgentChats } from './use-lightweight-agent-chats'
import { useHostStructuredAgentAvailability } from '@/runtime/native-chat/agent-catalogs/use-host-structured-agent-availability'

const LOCAL_AVAILABILITY_OWNER = {
  executionHostId: 'local',
  runtimeId: null,
  pairingRevision: undefined,
  contact: 'local',
  hold: true
}

export function SidebarAgentsSection({ onOpen }: { onOpen: () => void }): React.JSX.Element {
  const t = useTranslate()
  const collapsed = useAppStore((s) => s.collapsedGroups.has(AGENTS_GROUP_KEY))
  const toggle = useAppStore((s) => s.toggleCollapsedGroup)
  const { catalog, failed, refresh, feed } = useLightweightAgentChats()
  const availability = useHostStructuredAgentAvailability(LOCAL_AVAILABILITY_OWNER)
  return (
    <div className="flex min-h-0 shrink-0 flex-col" data-agent-section="">
      <SidebarSectionHeader
        title={t('agents.section.title', 'Agent')}
        sectionId="agents"
        actions={null}
        fold={{
          collapsed,
          label: collapsed
            ? t('agents.section.expand', 'Expand Agent')
            : t('agents.section.collapse', 'Collapse Agent'),
          onToggle: () => toggle(AGENTS_GROUP_KEY)
        }}
      />
      {!collapsed ? (
        <div className="flex flex-col gap-0.5">
          {LIGHTWEIGHT_AGENTS.map((agent) => (
            <AgentDirectoryEntry
              key={agent}
              agent={agent}
              chats={catalog?.chats.filter((chat) => chat.agent === agent) ?? []}
              directory={catalog?.directories[agent] ?? ''}
              availability={
                availability?.state === 'received' ? availability.byAgent.get(agent) : undefined
              }
              refresh={refresh}
              feed={feed}
              onOpen={onOpen}
            />
          ))}
          {failed ? (
            <button
              type="button"
              className="h-8 px-2 text-left text-xs text-muted-foreground hover:bg-sidebar-accent"
              onClick={() => void refresh()}
            >
              {t('agents.loadFailed', 'Could not load chats. Retry')}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
