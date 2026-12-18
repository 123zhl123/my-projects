import { defineFixture } from '../../component-fixtures/component-fixture'
import { useAppStore } from '@/store'
import { SessionHubModalHost } from './SessionHubModalHost'

export const shortcut = defineFixture({
  width: 1280,
  setup() {
    window.api.runtime.call = async ({ method }) => ({
      id: 'fixture',
      ok: true,
      result:
        method === 'lightweightAgents.list'
          ? {
              chats: Array.from({ length: 24 }, (_, index) => ({
                sessionId: `fixture-${index}`,
                workspaceId: `agent-chat:codex:fixture-${index}`,
                agent: 'codex',
                title: `Session ${index + 1}`,
                lastActiveAt: 1000 + index
              })),
              directories: { codex: '/tmp', cfuse: '/tmp', antigravity: '/tmp' }
            }
          : { bots: [], groups: [], agents: [] },
      _meta: { runtimeId: 'fixture' }
    })
    window.api.runtime.subscribe = async () => ({ unsubscribe() {}, sendBinary() {} })
  },
  render: () => (
    <>
      <button type="button" onClick={() => useAppStore.getState().openModal('session-hub')}>
        Open Session Hub
      </button>
      <SessionHubModalHost />
    </>
  )
})
