import { withDocumentSavesOnly } from './document-viewer-visibility'
import { nativeChatShowsPromptSuggestions } from '../../../../../../../shared/native-chat/settings/native-chat-appearance-settings'
import type { StructuredAgentSessionReadEffects } from './structured-agent-session-read-owner-contract'

export function createStructuredReadInterest(
  sessionId: string,
  activations: ReadonlyMap<symbol, StructuredAgentSessionReadEffects>
) {
  const listeners = new Set<() => void>()
  const replyTextShown = (): boolean =>
    [...activations.values()].some((effects) => effects.showsReplyText === true)
  return {
    replyTextShown,
    replyText: withDocumentSavesOnly(sessionId, {
      shown: replyTextShown,
      subscribe: (changed: () => void) => {
        listeners.add(changed)
        return () => listeners.delete(changed)
      }
    }),
    noteReaders: (before: boolean): void => {
      if (replyTextShown() !== before) {
        listeners.forEach((changed) => changed())
      }
    },
    wantsSuggestions: (): boolean =>
      [...activations.values()].some(
        (effects) =>
          effects.showsPromptSuggestions !== false &&
          nativeChatShowsPromptSuggestions(effects.getState().settings)
      )
  }
}
