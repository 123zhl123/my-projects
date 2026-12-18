import {
  editFilesFromToolPair,
  isEditToolName
} from '../native-chat/tools/native-chat-edit-normalize'
import type { AgentJournalRenderItem } from '../agent-session/journal/agent-session-journal-types'
import { editFilesFromPatchText } from '../native-chat/tools/native-chat-edit-patch-files'

const DOCUMENT =
  /\.(?:md|mdx|markdown|txt|rst|adoc|org|pdf|docx?|odt|rtf|pptx?|odp|xlsx?|ods|csv|tsv|pages|key|numbers)$/i

export function isBotGroupDocumentPath(path: string): boolean {
  return (
    DOCUMENT.test(path) &&
    ![...path].some((char) => char.charCodeAt(0) < 32) &&
    !/^[a-z][a-z\d+.-]*:/i.test(path.replace(/^[a-z]:[\\/]/i, '')) &&
    !path.split(/[\\/]/).includes('..')
  )
}

/** Input must already be the operation window from indexBotGroupJournal, never a whole session. */
export function botGroupTurnDocumentPaths(items: readonly AgentJournalRenderItem[]): string[] {
  const paths = new Set<string>()
  for (const { body } of items) {
    if (body.kind === 'diff') {
      const files = editFilesFromPatchText(body.patch.head, body.path, true, body.paths)
      // Single-file Codex writes retain only raw content; the host verifies this explicit path still exists.
      if (files === null && isBotGroupDocumentPath(body.path)) {
        paths.add(body.path)
      }
      for (const file of files ?? []) {
        if (file.changeKind !== 'deleted' && isBotGroupDocumentPath(file.path)) {
          paths.add(file.path)
        }
      }
    } else if (
      body.kind === 'tool-call' &&
      isEditToolName(body.name) &&
      body.state === 'completed' &&
      (body.exitCode === undefined || body.exitCode === 0)
    ) {
      for (const file of editFilesFromToolPair({
        ...body,
        result: { output: body.output?.head }
      }) ?? []) {
        if (file.changeKind !== 'deleted' && isBotGroupDocumentPath(file.path)) {
          paths.add(file.path)
        }
      }
    }
  }
  return [...paths]
}
