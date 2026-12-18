import { useAppStore } from '@/store'
import { useSessionHubData } from './use-session-hub-data'
import { SessionHubContent } from './SessionHubContent'

export function SessionHubModal(): React.JSX.Element | null {
  const visible = useAppStore((state) => state.activeModal === 'session-hub')
  const closeModal = useAppStore((state) => state.closeModal)
  const data = useSessionHubData(visible)

  if (!visible) {
    return null
  }

  return (
    <SessionHubContent
      createTargets={data.createTargets}
      existingSessions={data.existingSessions}
      loadingWorkersForKey={data.loadingWorkersForKey}
      ensureAllWorkersLoaded={data.ensureAllWorkersLoaded}
      refreshAgentCatalog={data.refreshAgentCatalog}
      closeModal={closeModal}
    />
  )
}

export default SessionHubModal
