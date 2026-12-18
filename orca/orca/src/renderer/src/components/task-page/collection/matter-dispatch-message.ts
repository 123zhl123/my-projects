import type {
  CollectedMatter,
  MatterCachedFile
} from '../../../../../shared/work-items/matter-collection-types'
import { getMatterCategoryLabel } from './matter-categories'
import { formatMatterTodoTime } from '../../../../../shared/work-items/matter-todo-source'
import {
  collectMatterEvidenceFileRequests,
  matterFileSegmentKey,
  parseMatterExcerpt,
  resolveMatterDetailParts,
  resolveMatterTitle
} from './matter-display-formatting'

export type MatterDispatchMessageInput = {
  item: CollectedMatter
  includeBody: boolean
  includeMessages: boolean
  extraInstruction: string
  mentionBotName?: string
  cachedFiles?: ReadonlyMap<string, MatterCachedFile>
}

function formatDispatchTimestamp(timestamp: number): string {
  const date = new Date(timestamp)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function composeMatterDispatchMessage(input: MatterDispatchMessageInput): {
  text: string
  isEmpty: boolean
} {
  const sections: string[] = []
  const title = resolveMatterTitle(input.item)
  const parsed = resolveMatterDetailParts(input.item)
  if (input.includeBody) {
    const body = (parsed.body || input.item.content).trim()
    const headerLines = [
      '## 邮件正文',
      `标题：${title}`,
      ...(input.item.todo
        ? [
            `来源：蚂蚁钉待办 · ${input.item.todo.taskId}`,
            `待办状态：${input.item.todo.isDone ? '已完成' : '未完成'}`,
            `截止时间：${formatMatterTodoTime(input.item.todo.dueAt)}`
          ]
        : []),
      ...(input.item.category ? [`分类：${getMatterCategoryLabel(input.item.category)}`] : [])
    ]
    sections.push(body ? `${headerLines.join('\n')}\n\n${body}` : headerLines.join('\n'))
  }
  if (input.includeMessages && input.item.sources.length > 0) {
    const rows = input.item.sources.map((source, index) => {
      const meta = `${index + 1}. [${formatDispatchTimestamp(source.sentAt)}] ${source.conversationName} · ${source.senderName}`
      const content = source.excerpt.trim()
      const linkLine = source.url ? `\n链接：${source.url}` : ''
      const fileLines: string[] = []
      if (input.cachedFiles?.size) {
        const parsedExcerpt = parseMatterExcerpt(source.excerpt)
        const requests = collectMatterEvidenceFileRequests(source, parsedExcerpt.quoted)
        for (const request of requests) {
          const cached = input.cachedFiles.get(
            matterFileSegmentKey(
              request.conversationId,
              request.messageId,
              request.source,
              request.resourceId
            )
          )
          if (cached) {
            fileLines.push(`本地文件：${cached.fileName}（${cached.localPath}）`)
          }
        }
      }
      const filesBlock = fileLines.length > 0 ? `\n${fileLines.join('\n')}` : ''
      return `${meta}\n${content}${linkLine}${filesBlock}`
    })
    sections.push(
      `## ${input.item.todo ? '原始待办记录' : '邮件消息'}（共 ${input.item.sources.length} 条）\n\n${rows.join('\n\n')}`
    )
  }
  const extra = input.extraInstruction.trim()
  if (extra) {
    sections.push(`## 补充内容\n\n${extra}`)
  }
  if (sections.length === 0) {
    return { text: '', isEmpty: true }
  }
  const mention = input.mentionBotName?.trim()
  const bodyText = sections.join('\n\n')
  return {
    text: mention ? `@${mention}\n\n${bodyText}` : bodyText,
    isEmpty: false
  }
}
