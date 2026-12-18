// @vitest-environment happy-dom

import { Editor } from '@tiptap/core'
import { act, cleanup, fireEvent, render, within } from '@testing-library/react'
import { createRef } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { NativeChatPromptEditor } from './NativeChatPromptEditor'
import type { NativeChatComposerInput } from './native-chat-composer-input'
import {
  useNativeChatComposerKeyDown,
  type UseNativeChatComposerKeyDownArgs
} from './use-native-chat-composer-keydown'

afterEach(cleanup)

const noop = () => {}

function mountEditor(draft: string, overrides: Partial<UseNativeChatComposerKeyDownArgs> = {}) {
  const input = createRef<NativeChatComposerInput>()
  const send = vi.fn()
  const steerHead = vi.fn()
  const onChange = vi.fn()
  const modifiers = /Mac/u.test(navigator.userAgent) ? { metaKey: true } : { ctrlKey: true }
  function Composer() {
    const options: UseNativeChatComposerKeyDownArgs = {
      draft,
      autocomplete: { mode: 'none' },
      mentionFiles: { files: [], loading: false, failed: false },
      completeMention: noop,
      activeSuggestion: 0,
      isComposing: () => false,
      completePickerItem: noop,
      dispatchPickerCommand: noop,
      dismissPicker: noop,
      interrupt: undefined,
      send,
      steerHead,
      setActiveSuggestion: noop,
      setDraft: noop,
      setCaret: noop,
      ...overrides
    }
    const onKeyDown = useNativeChatComposerKeyDown(options)
    return (
      <NativeChatPromptEditor
        inputRef={input}
        initialValue={draft}
        disabled={false}
        placeholder="Message"
        onKeyDownCapture={onKeyDown}
        aria-expanded={options.autocomplete.mode !== 'none'}
        isComposing={options.isComposing}
        onChange={onChange}
        onSelect={noop}
      />
    )
  }
  const { container } = render(<Composer />)
  const textbox = within(container).getByRole('textbox')
  if (!('editor' in textbox) || !(textbox.editor instanceof Editor) || !input.current) {
    throw new Error('prompt editor not mounted')
  }
  const editor = textbox.editor
  const selection = input.current
  const select = (from: number, to = from) => act(() => selection.setSelectionRange(from, to))
  const enter = (event: KeyboardEventInit = {}) =>
    fireEvent.keyDown(textbox, { key: 'Enter', ...event })
  select(draft.length)
  return { input: selection, editor, onChange, send, steerHead, modifiers, select, enter }
}

it('splits the selected list item, preserves its other text and undoes renumbering in one step', () => {
  const { input, editor, onChange, select, enter } = mountEditor('8. fooSELECTbar\n9. b\n10. c')
  select(6, 12)
  enter({ shiftKey: true })
  expect(input.value).toBe('8. foo\n9. bar\n10. b\n11. c')
  expect(input.selectionStart).toBe(10)
  expect(input.selectionEnd).toBe(10)
  expect(onChange).toHaveBeenCalledTimes(1)

  act(() => editor.commands.undo())
  expect(input.value).toBe('8. fooSELECTbar\n9. b\n10. c')
  expect([input.selectionStart, input.selectionEnd]).toEqual([6, 12])
  act(() => editor.commands.redo())
  expect(input.value).toBe('8. foo\n9. bar\n10. b\n11. c')
})

it('exits the empty item at the existing line and restores it with undo', () => {
  const { input, editor, enter } = mountEditor('1. a\n  - [ ] ')
  enter({ shiftKey: true })
  expect(input.value).toBe('1. a\n')
  expect(input.selectionStart).toBe(5)
  act(() => editor.commands.undo())
  expect(input.value).toBe('1. a\n  - [ ] ')
})

it('uses the normal newline inside fenced code', () => {
  const { input, enter } = mountEditor('```md\n1. x')
  enter({ shiftKey: true })
  expect(input.value).toBe('```md\n1. x\n')
})

it('keeps Enter and Option+Enter as send, and the primary modifier chords as alternate send and steer', () => {
  const { input, send, steerHead, enter, modifiers } = mountEditor('1. send this')
  enter()
  enter({ altKey: true })
  enter(modifiers)
  enter({ ...modifiers, shiftKey: true })
  expect(send.mock.calls).toEqual([[], [], [{ alternate: true }]])
  expect(steerHead).toHaveBeenCalledTimes(1)
  expect(input.value).toBe('1. send this')
})

it('defers Enter to the file picker and keeps its Shift+Enter a plain newline', () => {
  const completeMention = vi.fn()
  const { input, send, enter } = mountEditor('1. @src', {
    autocomplete: { mode: 'mention', query: 'src', triggerKey: '@src' },
    mentionFiles: { files: ['src/main.ts'], loading: false, failed: false },
    completeMention
  })
  enter()
  expect(completeMention).toHaveBeenCalledWith('src/main.ts')
  expect(send).not.toHaveBeenCalled()
  enter({ shiftKey: true })
  expect(input.value).toBe('1. @src\n')
})

it('defers Enter to an open slash picker embedded in the list item', () => {
  const completePickerItem = vi.fn()
  const item = {
    kind: 'command' as const,
    id: 'plan',
    name: 'plan',
    token: '/plan',
    skillCollision: false
  }
  const { input, send, enter } = mountEditor('1. /pl', {
    autocomplete: {
      mode: 'slash',
      query: 'pl',
      triggerKey: '/pl',
      prefix: '/',
      items: [item],
      dispatchable: false,
      grouped: false,
      commandsEnabled: true,
      skillsEnabled: false,
      skillStatus: 'ready'
    },
    completePickerItem
  })
  enter()
  expect(completePickerItem).toHaveBeenCalledWith(item)
  expect(send).not.toHaveBeenCalled()
  expect(input.value).toBe('1. /pl')
})

const composingKeys = [{ isComposing: true }, { keyCode: 229 }, { trackedComposition: true }]
it.each(composingKeys)('leaves the draft and send untouched while composing (%j)', (key) => {
  const { trackedComposition, ...event } = key
  const { input, send, enter } = mountEditor('1. 输入法', {
    isComposing: () => !!trackedComposition
  })
  enter(event)
  enter({ ...event, shiftKey: true })
  expect(input.value).toBe('1. 输入法')
  expect(send).not.toHaveBeenCalled()
})
