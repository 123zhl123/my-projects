import { ExternalLink } from 'lucide-react'
import { useMemo, type ComponentPropsWithoutRef } from 'react'
import type { ExtraProps } from 'react-markdown'
import type { CommentMarkdownExtension } from '@/components/comment-markdown/CommentMarkdown'
import type { CommentMarkdownLinkClickHandler } from '@/components/comment-markdown/comment-markdown-element-renderers'
import type {
  CollectedMatter,
  MatterCollectionConfig
} from '../../../../../shared/work-items/matter-collection-types'
import {
  buildPersonNameMatcher,
  collectMatterPersonNames,
  splitTextByPersonNames
} from './matter-person-matching'

export { collectMatterPersonNames, splitTextByPersonNames }

const PERSON_PROPERTY = 'dataMatterPerson'
const SKIPPED_PERSON_NODES = new Set([
  'code',
  'inlineCode',
  'link',
  'linkReference',
  'heading',
  'html',
  'math',
  'inlineMath'
])

const MATTER_SECTION_LABEL_PREFIX =
  /^(事项概要|概要|背景(?:与(?:现状|目标|说明|讨论))?|现状|问题(?:现象|背景|说明)?|现象|核心根因|根因|原因(?:分析)?|技术细节|关键信息|方案|处理(?:方案|进展|与状态|方式|结果)(?:与要求)?|进展|最新进展|审批进展|当前(?:状态|进展)|最新状态|结论|最新结论|有效结论|待办(?:事项|与注意)?|行动项|需要(?:本人)?(?:做|跟进|注意|确认)(?:\/(?:注意|跟进))?|后续(?:跟进|安排|计划)|注意(?:事项)?|风险(?:与注意)?|对接(?:人|信息)|补充(?:说明)?)(?:[（(][^）)\n]{1,24}[）)])?[：:]\s*/

const SECTION_HEADING_STYLE = { borderLeftColor: 'hsl(210 75% 54%)' } as const
const PERSON_HIGHLIGHT_STYLE = {
  backgroundColor: 'color-mix(in srgb, hsl(210 78% 58%) 18%, var(--background))'
} as const

type MarkdownNode = {
  type: string
  depth?: number
  value?: string
  data?: { hName?: string; hProperties?: Record<string, string> }
  children?: MarkdownNode[]
}

function plainNodeText(node: MarkdownNode): string {
  return node.value ?? node.children?.map(plainNodeText).join('') ?? ''
}

function splitSingleParagraphLine(children: MarkdownNode[]): MarkdownNode[] | null {
  if (children.length === 0) {
    return null
  }
  const [first, second, ...rest] = children
  if (first.type === 'strong') {
    const strongText = plainNodeText(first).trim()
    const strongEndsColon = /[：:]$/.test(strongText)
    const secondText = second?.type === 'text' ? (second.value ?? '') : ''
    const secondStartsColon = !strongEndsColon && /^[：:]\s*/.test(secondText)
    if (
      (strongEndsColon || secondStartsColon) &&
      strongText.length >= 2 &&
      strongText.length <= 32
    ) {
      const label = strongText.replace(/[：:]\s*$/, '').trim()
      if (!label) {
        return null
      }
      const nextChildren: MarkdownNode[] = []
      if (second) {
        if (second.type === 'text') {
          const stripped = secondStartsColon
            ? secondText.replace(/^[：:]\s*/, '')
            : secondText.replace(/^\s+/, '')
          if (stripped) {
            nextChildren.push({ ...second, value: stripped })
          }
        } else {
          nextChildren.push(second)
        }
      }
      nextChildren.push(...rest)
      const heading: MarkdownNode = {
        type: 'heading',
        depth: 3,
        children: [{ type: 'text', value: label }]
      }
      return nextChildren.length > 0
        ? [heading, { type: 'paragraph', children: nextChildren }]
        : [heading]
    }
  }

  if (first.type === 'text' && first.value) {
    const match = first.value.match(MATTER_SECTION_LABEL_PREFIX)
    if (match) {
      const label = match[0].replace(/[：:]\s*$/, '').trim()
      const remainder = first.value.slice(match[0].length)
      const nextChildren: MarkdownNode[] = [
        ...(remainder ? [{ ...first, value: remainder }] : []),
        ...children.slice(1)
      ]
      const heading: MarkdownNode = {
        type: 'heading',
        depth: 3,
        children: [{ type: 'text', value: label }]
      }
      return nextChildren.length > 0
        ? [heading, { type: 'paragraph', children: nextChildren }]
        : [heading]
    }
  }
  return null
}

function splitParagraphSectionLabel(paragraph: MarkdownNode): MarkdownNode[] | null {
  const children = paragraph.children
  if (!children || children.length === 0) {
    return null
  }
  // Split single-newline (`break`) lines so legacy `背景：...\n根因：...` blocks promote each section.
  const lines: MarkdownNode[][] = [[]]
  for (const child of children) {
    if (child.type === 'break') {
      lines.push([])
    } else {
      lines.at(-1)?.push(child)
    }
  }
  if (lines.length === 1) {
    return splitSingleParagraphLine(lines[0])
  }
  let promoted = false
  const blocks: MarkdownNode[] = []
  let buffered: MarkdownNode[] = []
  const flushBuffered = (): void => {
    if (buffered.length > 0) {
      blocks.push({ type: 'paragraph', children: buffered })
      buffered = []
    }
  }
  for (const line of lines) {
    const split = splitSingleParagraphLine(line)
    if (split) {
      promoted = true
      flushBuffered()
      blocks.push(...split)
    } else if (line.length > 0) {
      if (buffered.length > 0) {
        buffered.push({ type: 'break' })
      }
      buffered.push(...line)
    }
  }
  flushBuffered()
  return promoted ? blocks : null
}

function promoteMatterSectionHeadings(tree: MarkdownNode): void {
  if (!tree.children) {
    return
  }
  tree.children = tree.children.flatMap((child) => {
    if (child.type !== 'paragraph') {
      return [child]
    }
    return splitParagraphSectionLabel(child) ?? [child]
  })
}

function highlightMatterPeopleNodes(node: MarkdownNode, matcher: RegExp): void {
  if (SKIPPED_PERSON_NODES.has(node.type) || !node.children) {
    return
  }
  node.children = node.children.flatMap((child) => {
    if (child.type === 'text' && child.value !== undefined && !child.data) {
      const value = child.value
      const parts: MarkdownNode[] = []
      let cursor = 0
      for (const match of value.matchAll(matcher)) {
        const index = match.index ?? 0
        if (index > cursor) {
          parts.push({ type: 'text', value: value.slice(cursor, index) })
        }
        parts.push({
          type: 'text',
          value: match[0],
          data: { hName: 'span', hProperties: { [PERSON_PROPERTY]: 'true' } }
        })
        cursor = index + match[0].length
      }
      if (cursor === 0) {
        return [child]
      }
      if (cursor < value.length) {
        parts.push({ type: 'text', value: value.slice(cursor) })
      }
      return parts
    }
    highlightMatterPeopleNodes(child, matcher)
    return [child]
  })
}

type SpanProps = ComponentPropsWithoutRef<'span'> & ExtraProps

function MatterHighlightSpan({ node: _node, ...props }: SpanProps): React.JSX.Element {
  if ('data-matter-person' in props) {
    return (
      <span
        {...props}
        className="mx-0.5 inline rounded-sm px-1 py-px font-medium text-foreground"
        style={PERSON_HIGHLIGHT_STYLE}
      />
    )
  }
  return <span {...props} />
}

function MatterSectionHeading({
  children
}: ComponentPropsWithoutRef<'h3'> & ExtraProps): React.JSX.Element {
  return (
    <h3
      className="mt-5 mb-2 flex items-center border-l-[3px] pl-2.5 text-[14.5px] leading-snug font-semibold tracking-[-0.01em] text-foreground first:mt-0"
      style={SECTION_HEADING_STYLE}
    >
      {children}
    </h3>
  )
}

export function createMatterMarkdownExtension(
  personNames: readonly string[],
  onLinkClick?: CommentMarkdownLinkClickHandler
): CommentMarkdownExtension {
  const matcher = buildPersonNameMatcher(personNames)
  return {
    remarkPlugins: [
      () => (tree: MarkdownNode) => {
        promoteMatterSectionHeadings(tree)
        if (matcher) {
          highlightMatterPeopleNodes(tree, matcher)
        }
      }
    ],
    sanitizeAttributes: { span: [PERSON_PROPERTY] },
    components: {
      h2: MatterSectionHeading,
      h3: MatterSectionHeading,
      h4: MatterSectionHeading,
      span: MatterHighlightSpan,
      a: ({ href, children }) => (
        <a
          href={href || undefined}
          target="_blank"
          rel="noreferrer"
          className="inline rounded-sm bg-[color-mix(in_srgb,hsl(212_85%_55%)_10%,transparent)] px-1 py-px font-medium text-[hsl(212_85%_44%)] underline decoration-[color-mix(in_srgb,hsl(212_85%_50%)_42%,transparent)] underline-offset-2 transition-colors hover:bg-[color-mix(in_srgb,hsl(212_85%_55%)_18%,transparent)] hover:decoration-current dark:text-[hsl(210_95%_68%)]"
          onClick={(event) => {
            event.stopPropagation()
            onLinkClick?.(event, href)
          }}
          onAuxClick={(event) => {
            if (event.button === 1) {
              event.stopPropagation()
              onLinkClick?.(event, href)
            }
          }}
        >
          {children}
          <ExternalLink
            className="ml-0.5 inline size-3 align-[-0.12em] opacity-80"
            aria-hidden="true"
          />
        </a>
      )
    }
  }
}

export function useMatterMarkdownExtension(
  item: Pick<CollectedMatter, 'people' | 'sources'>,
  config: Pick<MatterCollectionConfig, 'identity' | 'sources'> | null | undefined,
  onLinkClick?: CommentMarkdownLinkClickHandler,
  extraPeople?: readonly string[]
): CommentMarkdownExtension {
  const personKey = useMemo(
    () => collectMatterPersonNames(item, config, extraPeople).join('\0'),
    [item, config, extraPeople]
  )
  return useMemo(
    () => createMatterMarkdownExtension(personKey ? personKey.split('\0') : [], onLinkClick),
    [personKey, onLinkClick]
  )
}
