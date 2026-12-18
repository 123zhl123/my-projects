type TextRange = { from: number; to: number }
type NumberEdit = TextRange & { text: string }

type MarkdownListNewline = TextRange & {
  /** An empty prefix means the empty item is deleted instead of splitting the line. */
  prefix: string
  numbers: NumberEdit[]
}

function inFencedCode(beforeLine: string): boolean {
  let fence: string | undefined
  for (const line of beforeLine.split('\n')) {
    const match = /^[ \t]*(`{3,}|~{3,})(.*)$/u.exec(line)
    if (!match) {
      continue
    }
    const [, marker, tail] = match
    if (fence) {
      if (marker[0] === fence[0] && marker.length >= fence.length && !tail.trim()) {
        fence = undefined
      }
    } else if (marker[0] === '~' || !tail.includes('`')) {
      fence = marker
    }
  }
  return fence !== undefined
}

const orderedItem = /^([ \t]*)(\d+)([.)])(?:[ \t]+|$)/u
const bulletItem = /^([ \t]*)([-*+])(?:[ \t]+|$)(?:\[[ xX]\](?:[ \t]+|$))?/u

function nextNumber(number: string): string {
  return String(BigInt(number) + 1n).padStart(number.length, '0')
}

export function markdownListNewline(
  text: string,
  from: number,
  to: number
): MarkdownListNewline | null {
  const lineStart = from === 0 ? 0 : text.lastIndexOf('\n', from - 1) + 1
  const nextLine = text.indexOf('\n', from)
  const lineEnd = nextLine === -1 ? text.length : nextLine
  const line = text.slice(lineStart, lineEnd)
  const ordered = orderedItem.exec(line)
  const item = ordered ?? bulletItem.exec(line)
  if (!item || from < lineStart + item[0].length || inFencedCode(text.slice(0, lineStart))) {
    return null
  }
  const numbers: NumberEdit[] = []
  if (from === lineEnd && to === from && !line.slice(item[0].length).trim()) {
    return { from: lineStart, to, prefix: '', numbers }
  }
  const [, indent, marker] = item
  if (!ordered) {
    const task = item[0].includes('[') ? '[ ] ' : ''
    return { from, to, prefix: `${indent}${marker} ${task}`, numbers }
  }

  const delimiter = ordered[3]
  let expected = nextNumber(marker)
  const prefix = `${indent}${expected}${delimiter} `
  // Only adjust the immediately following sequence of siblings in the same list.
  if (to <= lineEnd) {
    let start = lineEnd + 1
    for (const following of text.slice(start).split('\n')) {
      const sibling = orderedItem.exec(following)
      if (
        !sibling ||
        sibling[1] !== indent ||
        sibling[2] !== expected ||
        sibling[3] !== delimiter
      ) {
        break
      }
      expected = nextNumber(sibling[2])
      const numberStart = start + indent.length
      numbers.push({ from: numberStart, to: numberStart + sibling[2].length, text: expected })
      start += following.length + 1
    }
  }
  return { from, to, prefix, numbers }
}
