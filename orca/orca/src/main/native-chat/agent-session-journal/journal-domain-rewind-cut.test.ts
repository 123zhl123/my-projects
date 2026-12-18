import { expect, it } from 'vitest'
import { agentJournalItemKey } from '../../../shared/agent-session/journal/agent-session-journal-item-key'
import { planJournalDomainRewindCut } from './journal-domain-rewind-cut'
import { messageFixture, target } from './journal-sql-message.test-fixture'
import { JournalSqlScope } from './journal-sql-scope'

it.each(['claude', 'cfuse'])('finds the Claude transcript boundary for %s', (provider) => {
  const { db, seedItem } = messageFixture()
  try {
    const beforeMessage = { sessionId: 'source', uuid: 'user-message' }
    const itemId = agentJournalItemKey({ provider: 'claude', ...beforeMessage })
    seedItem({
      itemId,
      revision: 0,
      sequence: 2,
      observedAt: 1,
      body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text: 'edit this' }] },
      turnScope: { kind: 'thread' }
    })
    const scope = new JournalSqlScope(db, target.sessionId, target.epoch)
    const selection = { itemId, provider, nativeId: 'source' }
    expect(planJournalDomainRewindCut(scope, selection)?.cut).toEqual({
      floor: 0,
      providerItemId: itemId,
      beforeMessage
    })
    expect(planJournalDomainRewindCut(scope, { ...selection, provider: 'antigravity' })).toBeNull()
  } finally {
    db.close()
  }
})
