import type { AgentJournalRenderItem } from '../journal/agent-session-journal-types'
import { agentJournalItemSubagentId } from '../journal/agent-session-journal-producer'

/** Only known configuration notices repeat across acquisitions; runtime warnings stay visible. */
export function structuredSessionConfigWarningKey(item: AgentJournalRenderItem): string | null {
  const { body } = item
  if (
    body.kind !== 'status' ||
    body.tone !== 'warning' ||
    body.failure ||
    item.shortened ||
    body.providerFrame?.provider !== 'codex' ||
    body.providerFrame.payload.truncated ||
    !['notification:warning', 'notification:configWarning'].includes(body.providerFrame.kind)
  ) {
    return null
  }
  const text = body.text.trim()
  if (
    !text.startsWith('Under-development features enabled: ') &&
    !/^clamping SessionEnd hook timeout to \d+(?:\.\d+)?s in \S/.test(text)
  ) {
    return null
  }
  return JSON.stringify([agentJournalItemSubagentId(item), text])
}
