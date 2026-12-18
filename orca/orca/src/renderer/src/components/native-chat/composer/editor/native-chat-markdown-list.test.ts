import { expect, it } from 'vitest'
import { markdownListNewline } from './native-chat-markdown-list'

function insertNewline(marked: string): string | null {
  const from = marked.indexOf('|')
  const to = marked.lastIndexOf('|')
  const text = marked.replaceAll('|', '')
  const edit = markdownListNewline(text, from, from === to ? from : to - 1)
  if (!edit) {
    return null
  }
  let result = text
  for (const number of edit.numbers.toReversed()) {
    result = result.slice(0, number.from) + number.text + result.slice(number.to)
  }
  const insertion = edit.prefix ? `\n${edit.prefix}` : ''
  return `${result.slice(0, edit.from)}${insertion}|${result.slice(edit.to)}`
}

it.each([
  ['1. 第一项|', '1. 第一项\n2. |'],
  ['9. x|', '9. x\n10. |'],
  ['12. x|', '12. x\n13. |'],
  ['  1. x|', '  1. x\n  2. |'],
  ['\t1) x|', '\t1) x\n\t2) |'],
  ['009. x|', '009. x\n010. |'],
  ['999999999999999999. x|', '999999999999999999. x\n1000000000000000000. |'],
  ['- x|', '- x\n- |'],
  ['* x|', '* x\n* |'],
  ['+ x|', '+ x\n+ |'],
  ['- [ ] x|', '- [ ] x\n- [ ] |'],
  ['  - [x] x|', '  - [x] x\n  - [ ] |'],
  ['  + [X] x|', '  + [X] x\n  + [ ] |'],
  ['1. foo|bar', '1. foo\n2. |bar'],
  ['1. foo|selected|bar', '1. foo\n2. |bar'],
  ['1. foo|selected\n2. x|bar', '1. foo\n2. |bar'],
  ['1. a|\n2. b\n3. c', '1. a\n2. |\n3. b\n4. c'],
  ['8. a|\n9. b\n10. c', '8. a\n9. |\n10. b\n11. c'],
  ['  1) a|\n  2) b\n    3) c\n  3) d', '  1) a\n  2) |\n  3) b\n    3) c\n  3) d'],
  ['1. a|\n2) b\n2. c', '1. a\n2. |\n2) b\n2. c'],
  ['1. a|\n3. c\n4. d', '1. a\n2. |\n3. c\n4. d'],
  ['1. a|\n```\n2. b\n```', '1. a\n2. |\n```\n2. b\n```'],
  ['1. a\n2. |\n3. c', '1. a\n|\n3. c'],
  ['  2. \t |', '|'],
  ['- |', '|'],
  ['- [ ] |', '|'],
  ['  - [X]|', '|'],
  ['```md\n1. x\n```\n1. a|', '```md\n1. x\n```\n1. a\n2. |']
])('continues or exits the list at %j', (marked, expected) => {
  expect(insertNewline(marked)).toBe(expected)
})

it.each([
  'plain text|',
  '|\n1. x',
  '1|. x',
  '1.x|',
  '-x|',
  '```ts\n1. x|\n```',
  '````md\n```\n- x|\n````',
  '  ~~~md\n  - [ ] x|\n  ~~~'
])('leaves ordinary newline behavior at %j', (marked) => {
  expect(insertNewline(marked)).toBeNull()
})
