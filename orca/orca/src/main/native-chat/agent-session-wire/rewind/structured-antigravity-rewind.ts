import type { AgentSessionRecord } from '../../../../shared/agent-session/lifecycle/agent-session-record'
import { ANTIGRAVITY_REWIND_TRANSCRIPT_LIMIT } from '../../../../shared/agent-session/lifecycle/rewind/agent-session-rewind'
import type { AgentJournalMessageItem } from '../../../../shared/agent-session/journal/agent-session-journal-types'
import { isBotGroupMemberSession } from '../../../../shared/bots/bot-group'
import type { JournalRewindCut } from '../../agent-session-journal/journal-domain-rewind-cut'
import type { AgentSessionJournalReads } from '../../agent-session-journal/journal-reads'
import type { StructuredAgentSessionHostDeps } from '../host/structured-agent-session-host-types'

export function antigravityPrivateChatRewind(
  deps: Pick<StructuredAgentSessionHostDeps, 'isBotHome'>,
  record: Pick<AgentSessionRecord, 'provider' | 'location' | 'sessionId'> | null | undefined
): boolean {
  return (
    record?.provider === 'antigravity' &&
    record.location.workspaceKind === 'folder' &&
    !isBotGroupMemberSession(record.sessionId) &&
    deps.isBotHome?.(record.location.workspaceId) === true
  )
}

// Bound each excerpt before serializing, then keep the most recent complete exchanges under the
// encoded budget. JSON escapes prevent historical text from impersonating transcript structure.
const EXCERPT_LIMIT = 4_000
const TRUNCATED = '…'

export async function readAntigravityRewindTranscript(
  reads: Pick<AgentSessionJournalReads, 'visitItems'>,
  cut: Extract<JournalRewindCut, { beforeJournalItem: unknown }>
): Promise<string | undefined> {
  const saved: string[] = []
  let size = 2
  let user: string | undefined
  let assistant: string | undefined
  const save = () => {
    if (!user || !assistant) {
      return
    }
    const exchange = JSON.stringify({ user, assistant })
    if (exchange.length + 2 > ANTIGRAVITY_REWIND_TRANSCRIPT_LIMIT) {
      return
    }
    while (size + exchange.length + 1 > ANTIGRAVITY_REWIND_TRANSCRIPT_LIMIT) {
      size -= saved.shift()!.length + 1
    }
    saved.push(exchange)
    size += exchange.length + 1
  }

  const boundary = cut.beforeJournalItem
  await reads.visitItems({ kinds: ['message'] }, (_id, sequence, body, attribution, item) => {
    if (
      body.kind !== 'message' ||
      sequence <= cut.floor ||
      sequence > boundary.sequence ||
      (sequence === boundary.sequence && (item.sequenceIndex ?? 0) >= boundary.sequenceIndex) ||
      attribution.agentId ||
      attribution.producerKind === 'background'
    ) {
      return
    }
    if (body.role === 'user') {
      save()
      user = !body.command && !body.sentAs ? excerpt(body.blocks) : undefined
      assistant = undefined
    } else if (body.role === 'assistant' && user) {
      const text = excerpt(body.blocks)
      if (text) {
        assistant = text
      }
    }
  })
  save()
  return saved.length ? `[${saved.join(',')}]` : undefined
}

function excerpt(blocks: AgentJournalMessageItem['blocks']): string {
  let text = ''
  for (const block of blocks) {
    if (block.type !== 'text') {
      continue
    }
    const remaining = EXCERPT_LIMIT - text.length
    if (block.text.length > remaining) {
      return (
        (
          text.slice(0, EXCERPT_LIMIT - 1) + block.text.slice(0, Math.max(0, remaining - 1))
        ).toWellFormed() + TRUNCATED
      )
    }
    text += block.text
  }
  return text.trim()
}
