import { useEffect, useState, type ReactNode, type RefObject } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { callBotRpc } from '@/lib/bot-hosts'
import { openBotGroupRoom } from '@/lib/bot-group-catalog'
import { botGroupMemberViewId } from '../../../../shared/bots/bot-group-member-view'
import type { BotGroup, BotGroupTurn } from '../../../../shared/bots/bot-group'
import type { AgentJournalRenderItem } from '../../../../shared/agent-session/journal/agent-session-journal-types'
import type { NativeChatMessage } from '../../../../shared/native-chat/native-chat-types'
import type { CommentMarkdownLinkClickHandler } from '../comment-markdown/comment-markdown-element-renderers'
import { BotGroupReplyContext } from './bot-group-reply-context'

export function BotGroupTurnReply({
  group,
  turn,
  threadId,
  onConsensus,
  sectionRef,
  messages,
  items,
  settled,
  onLinkClick,
  children
}: {
  group?: BotGroup
  turn: BotGroupTurn
  threadId?: string
  onConsensus?: (text: string, operationId: string) => void
  sectionRef: RefObject<HTMLElement | null>
  messages: readonly NativeChatMessage[]
  items: readonly AgentJournalRenderItem[]
  settled: boolean
  onLinkClick: CommentMarkdownLinkClickHandler
  children: ReactNode
}): React.JSX.Element {
  const [documents, setDocuments] = useState<{ name: string; path: string }[]>([])
  useEffect(() => {
    if (!group || !settled) {
      return
    }
    let current = true
    void callBotRpc<{ documents: { name: string; path: string }[] }>(
      group,
      'bots.groups.turnDetails',
      { groupId: group.id, operationId: turn.operationId }
    )
      .then((result) => {
        if (current) {
          setDocuments(result.documents)
        }
      })
      .catch(() => {
        if (current) {
          setDocuments([])
        }
      })
    return () => {
      current = false
    }
  }, [group, turn.operationId, turn.documents, settled, items])
  return (
    <BotGroupReplyContext
      value={{
        documents: documents.length ? (
          <p data-group-related-files className="mt-3 text-xs text-chat-foreground-faint">
            相关文件：
            {documents.map((file, index) => (
              <span key={file.path}>
                {index > 0 ? '、' : ''}「
                <a
                  href={file.path}
                  className="text-chat-foreground underline underline-offset-2"
                  onClick={(event) => onLinkClick(event, file.path)}
                >
                  {file.name}
                </a>
                」
              </span>
            ))}
          </p>
        ) : null,
        actions:
          group && onConsensus ? (
            <>
              <Button
                variant="ghost"
                size="xs"
                onClick={() =>
                  void openBotGroupRoom(
                    group,
                    botGroupMemberViewId({
                      groupId: group.id,
                      threadId,
                      botId: turn.botId,
                      sessionId: turn.sessionId,
                      botName: turn.botName,
                      agent: turn.agent
                    }),
                    turn.botName
                  ).catch((error: unknown) => toast.error(String(error)))
                }
              >
                群内会话
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  const selection = window.getSelection()
                  const selected =
                    selection &&
                    sectionRef.current?.contains(selection.anchorNode) &&
                    sectionRef.current.contains(selection.focusNode)
                      ? selection.toString().trim()
                      : ''
                  const answer = messages.findLast((message) => message.role === 'assistant')
                  const text =
                    selected ||
                    answer?.blocks
                      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
                      .join('\n\n') ||
                    ''
                  onConsensus(text.slice(0, 2000), turn.operationId)
                }}
              >
                记入共识
              </Button>
            </>
          ) : null
      }}
    >
      {children}
    </BotGroupReplyContext>
  )
}
