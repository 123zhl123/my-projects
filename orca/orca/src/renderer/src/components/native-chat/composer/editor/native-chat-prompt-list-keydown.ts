import { closeHistory } from '@tiptap/pm/history'
import { Slice } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { markdownListNewline } from './native-chat-markdown-list'
import { promptText, promptTextOffset, promptTextPosition } from './native-chat-prompt-document'
import { promptTextContent } from './native-chat-prompt-document-text'

export function handlePromptListNewline(view: EditorView, event: KeyboardEvent): boolean {
  // Match the editor's existing Shift-Enter binding. The composer's capture handler gets send and
  // picker keys first.
  if (
    event.key !== 'Enter' ||
    !event.shiftKey ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.defaultPrevented ||
    event.isComposing ||
    event.keyCode === 229 ||
    view.composing ||
    !view.editable
  ) {
    return false
  }

  const { doc, selection, schema, tr } = view.state
  const edit = markdownListNewline(
    promptText(doc),
    promptTextOffset(doc, selection.from),
    promptTextOffset(doc, selection.to)
  )
  if (!edit) {
    return false
  }

  // Work backwards so later edits never shift the original offsets of earlier ones.
  for (const number of edit.numbers.toReversed()) {
    tr.insertText(
      number.text,
      promptTextPosition(doc, number.from),
      promptTextPosition(doc, number.to)
    )
  }
  const from = promptTextPosition(doc, edit.from)
  const to = promptTextPosition(doc, edit.to)
  let caret = edit.from
  if (edit.prefix) {
    const text = `\n${edit.prefix}`
    const content = schema.nodeFromJSON(promptTextContent(text))
    tr.replaceRange(from, to, new Slice(content.content, 1, 1))
    caret += text.length
  } else {
    tr.delete(from, to)
  }
  tr.setSelection(TextSelection.create(tr.doc, promptTextPosition(tr.doc, caret)))
  view.dispatch(closeHistory(tr).scrollIntoView())
  view.dispatch(closeHistory(view.state.tr))
  return true
}
