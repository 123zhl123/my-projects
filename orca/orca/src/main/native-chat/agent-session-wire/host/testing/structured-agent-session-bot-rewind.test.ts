import { afterEach, describe, expect, it, vi } from 'vitest'
import { agentJournalItemKey } from '../../../../../shared/agent-session/journal/agent-session-journal-item-key'
import { readTestHostJournal } from '../../../agent-session-journal/journal-observation.test-support'
import type { StructuredAgentSessionAdapter } from '../../providers/structured-agent-session-adapter'
import {
  HOST_TEST_LOCATION,
  HOST_TEST_THREAD,
  hostTestMessage,
  hostTestOperationId
} from './structured-agent-session-host-test-data.test-fixture'
import {
  createQueuedMessageTestRig,
  QUEUED_RIG_CALLER,
  type QueuedMessageTestRig
} from './structured-agent-session-queued-message-rig.test-fixture'

let rig: QueuedMessageTestRig | undefined
afterEach(async () => {
  await rig?.dispose()
  rig = undefined
})

const sessions = [
  { name: 'Bot Home', id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', workspaceKind: 'folder' },
  { name: 'Bot side chat', id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', workspaceKind: 'folder' },
  {
    name: 'project chat',
    id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    workspaceKind: 'git-worktree'
  },
  { name: 'group member', id: 'bot-group-member-test', workspaceKind: 'folder' }
] as const

describe('Native Chat rewind scope', () => {
  it.each(sessions)('enforces provider rewind support for $name', async ({ id, workspaceKind }) => {
    const rewind = vi.fn<NonNullable<StructuredAgentSessionAdapter['rewind']>>(async () => ({
      ok: true
    }))
    const current = await createQueuedMessageTestRig({
      sessionId: id,
      location: { ...HOST_TEST_LOCATION, workspaceKind },
      rewind
    })
    rig = current
    current.host.deps.adapter.readOptions = async () => ({ models: [], current: {} })
    const journal = current.host.collaboratorsForTests().sessions.get(id)!.journal
    const kept = {
      provider: 'codex',
      threadId: HOST_TEST_THREAD,
      turnId: 'kept',
      ordinal: 0
    } as const
    const cut = { ...kept, turnId: 'cut' }
    const tail = { ...kept, turnId: 'tail' }
    for (const identity of [kept, cut, tail]) {
      await journal.appendItem(identity, hostTestMessage(identity.turnId), {
        fence: 1,
        turnScope: { kind: 'thread' }
      })
    }
    const before = await readTestHostJournal(current.host, id)
    const fields = { itemId: agentJournalItemKey(cut), expectedEpoch: before.cursor.epoch }
    const apply = () =>
      current.host.rewind(QUEUED_RIG_CALLER, {
        envelope: current.envelope(fields, 'agentSession.rewind', hostTestOperationId()),
        ...fields
      })

    if (id === 'bot-group-member-test') {
      await expect(current.host.readOptions(id)).resolves.toMatchObject({
        rewind: { supported: false, reason: 'unsupported' }
      })
      await expect(apply()).resolves.toMatchObject({
        ok: false,
        refusal: { details: { rewindReason: 'unsupported' } }
      })
      expect(rewind).toHaveBeenCalledTimes(0)
      await expect(readTestHostJournal(current.host, id)).resolves.toEqual(before)
      return
    }

    await expect(current.host.readOptions(id)).resolves.toMatchObject({
      rewind: { supported: true }
    })
    vi.spyOn(current.host.deps.adapter, 'prepareRewind').mockResolvedValue({
      ok: true,
      revert: { threadId: HOST_TEST_THREAD, beforeTurnId: cut.turnId, keptTurnId: kept.turnId }
    })
    await expect(apply()).resolves.toMatchObject({ ok: true })
    expect(rewind).toHaveBeenCalledWith(expect.objectContaining({ beforeTurnId: cut.turnId }))
    await current.crashRestartHostFromDisk()
    const restored = await readTestHostJournal(current.host, id)
    expect(restored.cursor.epoch).not.toBe(before.cursor.epoch)
    expect(
      restored.items.filter(({ body }) => body.kind === 'message').map(({ itemId }) => itemId)
    ).toEqual([agentJournalItemKey(kept)])
  })
})
