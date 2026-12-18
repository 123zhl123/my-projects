import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { antigravityRewindContext } from '../../../acp/launch/antigravity-rewind-context'
import {
  closeTestAgentSessionDatabase,
  openTestAgentSessionDatabase,
  openTestAgentSessionRecordStore
} from '../../../runtime/agent-session/records/agent-session-record-store-test-harness'
import { seedTestAgentSessionRecordStore } from '../../../runtime/agent-session/records/agent-session-record-store-persistence.test-fixture'
import { activeProviderContext } from '../../../../shared/agent-session/conversation-context/agent-session-provider-context'
import { agentJournalItemKey } from '../../../../shared/agent-session/journal/agent-session-journal-item-key'
import { ACP_HANDLE_TRANSPORT } from '../../../acp/session/acp-structured-agent-definitions'
import { ANTIGRAVITY_REWIND_TRANSCRIPT_LIMIT } from '../../../../shared/agent-session/lifecycle/rewind/agent-session-rewind'
import { readTestJournalItems } from '../../agent-session-journal/journal-observation.test-support'
import { openAgentSessionJournal } from '../../agent-session-journal/journal-store-factory'
import { agentSessionRecordFixture } from '../../testing/agent-session-record-test-fixture'
import { createStructuredAgentSessionLogger } from '../host/structured-agent-session-logger'
import {
  antigravityPrivateChatRewind,
  readAntigravityRewindTranscript
} from './structured-antigravity-rewind'
import { recoverStructuredRewind } from './structured-rewind-recovery'

const sessionId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const workspaceId = 'bot-folder'

it('offers Antigravity rewind only in a private Bot workspace', () => {
  const record = agentSessionRecordFixture({
    sessionId,
    provider: 'antigravity',
    location: { workspaceId }
  })
  const deps = { isBotHome: (id: string) => id === workspaceId }
  expect(antigravityPrivateChatRewind(deps, record)).toBe(true)
  expect(antigravityPrivateChatRewind(deps, null)).toBe(false)
  expect(
    antigravityPrivateChatRewind(deps, { ...record, sessionId: 'bot-group-member-active' })
  ).toBe(false)
  expect(
    antigravityPrivateChatRewind(deps, {
      ...record,
      location: { ...record.location, workspaceId: 'project-folder' }
    })
  ).toBe(false)
})

it.each([0, 9])(
  'retires the ACP handle and restores only %s prior exchanges from disk',
  async (kept) => {
    const stateDirectory = await mkdtemp(join(tmpdir(), 'orca-antigravity-rewind-'))
    const retiredSessionId = 'provider-before-rewind'
    const agent = 'antigravity'
    const providerHandle = { transport: ACP_HANDLE_TRANSPORT, agent, nativeId: retiredSessionId }
    const record = agentSessionRecordFixture({
      sessionId,
      provider: agent,
      location: { workspaceId },
      providerHandleChain: [
        {
          linkId: 'old',
          handle: providerHandle,
          origin: 'created',
          mintedAtFence: 1,
          observedAt: 1
        }
      ]
    })
    const ownerIdentity = { sessionId, workspaceId, hostId: 'local', agent }
    try {
      await seedTestAgentSessionRecordStore(stateDirectory, { records: [record] })
      const store = await openTestAgentSessionRecordStore(stateDirectory)
      await store.reconcileOnRestart({
        sessionId,
        now: 1_000,
        probe: async () => ({ outcome: 'pid-absent' })
      })
      const journal = await openAgentSessionJournal({
        identity: { ...ownerIdentity, providerHandle },
        database: await openTestAgentSessionDatabase(stateDirectory)
      })
      const identity = (recordId: string) => ({
        provider: 'legacy' as const,
        agent,
        sessionId: retiredSessionId,
        recordId
      })
      const add = (id: string, role: 'user' | 'assistant', text: string) =>
        journal.appendItem(
          identity(id),
          { kind: 'message', role, blocks: [{ type: 'text', text }] },
          {
            fence: 1,
            turnScope: { kind: 'thread' }
          }
        )
      const itemId = agentJournalItemKey(identity('cut'))
      try {
        for (let index = 0; index < kept; index++) {
          await add(`earlier-${index}`, 'user', `question ${index}`)
          await add(`draft-${index}`, 'assistant', 'intermediate answer')
          await add(`reply-${index}`, 'assistant', `final answer ${index} ${'文'.repeat(9_000)}`)
        }
        await add('cut', 'user', 'withdraw this')
        await add('tail', 'assistant', 'withdraw this answer')
        const cut = await journal.reads.rewindCut({
          itemId,
          provider: agent,
          nativeId: retiredSessionId
        })
        if (!cut || !('beforeJournalItem' in cut)) {
          throw new Error('ACP rewind target was not resolved')
        }
        const transcript = await readAntigravityRewindTranscript(journal.reads, cut)
        if (kept) {
          expect(transcript).toBeDefined()
          expect(transcript!.length).toBeLessThanOrEqual(ANTIGRAVITY_REWIND_TRANSCRIPT_LIMIT)
          expect(transcript).toContain('question 8')
          expect(transcript).toContain('final answer 8')
          expect(transcript).not.toContain('question 0')
          expect(transcript).not.toContain('intermediate answer')
          expect(transcript).not.toContain('withdraw')
        } else {
          expect(transcript).toBeUndefined()
        }
        const operationId = '1700000000000-00000000000000000000000000000001'
        const callerKey = 'desktop'
        await store.admitOperation({ callerKey, operationId, fingerprint: 'rewind', now: 1_000 })
        await store.updateRecord(sessionId, {
          kind: 'rewind',
          fence: 1,
          rewind: {
            operationId,
            callerKey,
            itemId,
            expectedEpoch: journal.cursor().epoch,
            phase: 'prepared',
            providerRestart: { retiredSessionId, transcript }
          }
        })
        await recoverStructuredRewind(
          { store, logger: createStructuredAgentSessionLogger() },
          sessionId,
          journal,
          1
        )
      } finally {
        await journal.close()
      }
      await closeTestAgentSessionDatabase(stateDirectory)

      const reopened = await openTestAgentSessionRecordStore(stateDirectory)
      const restored = reopened.getRecord(sessionId)!
      expect(restored.rewind?.phase).toBe('completed')
      expect(restored.providerHandleChain).toEqual([])
      expect(activeProviderContext(restored)).toMatchObject({ head: null, pendingClear: true })
      const context = antigravityRewindContext(restored)
      if (kept) {
        expect(context).toContain('question 8')
        expect(context).not.toContain('withdraw')
        expect(
          antigravityRewindContext({
            ...restored,
            providerContextBoundary: { operationId: 'clear', afterFence: 2, clearedAt: 2 }
          })
        ).toBeNull()
      } else {
        expect(context).toBeNull()
      }

      const secondJournal = await openAgentSessionJournal({
        identity: { ...ownerIdentity, providerHandle: null },
        database: await openTestAgentSessionDatabase(stateDirectory)
      })
      try {
        const items = await readTestJournalItems(secondJournal)
        expect(
          items.some(
            (item) =>
              item.itemId === itemId || item.itemId === agentJournalItemKey(identity('tail'))
          )
        ).toBe(false)
        expect(items.filter((item) => item.body.kind === 'message')).toHaveLength(kept * 3)
      } finally {
        await secondJournal.close()
      }
    } finally {
      await closeTestAgentSessionDatabase(stateDirectory)
      await rm(stateDirectory, { force: true, recursive: true })
    }
  }
)
