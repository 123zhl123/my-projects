import type {
  AgentJournalRenderItem,
  AgentJournalSubmission
} from '../agent-session/journal/agent-session-journal-types'
import type { BotGroupTurn } from './bot-group'
import type { MessageMapTransfer, MessageMapTransferStatus } from './bot-group-message-map'

export type BotChatMessageMapBot = Pick<
  BotGroupTurn,
  'botId' | 'botName' | 'avatar' | 'avatarColor' | 'avatarOutfit'
>

export type BotChatMessageMapDispatch = {
  dispatchId: string
  taskId: string
  runId: string
  title: string
  spec: string
  status: 'pending' | 'dispatched' | 'completed' | 'failed' | 'circuit_broken'
  liveState: MessageMapTransferStatus
  lastFailure: string | null
  result: string | null
  agent: string | null
  createdAt: number
  dispatchedAt: number | null
  completedAt: number | null
  followUpOfDispatchId: string | null
  retryOfDispatchId: string | null
  workerHandles: readonly string[]
}

export type BotChatMessageMapMail = {
  id: string
  runId: string
  fromHandle: string
  toHandle: string
  subject: string
  body: string
  type:
    | 'status'
    | 'dispatch'
    | 'worker_done'
    | 'merge_ready'
    | 'escalation'
    | 'handoff'
    | 'decision_gate'
    | 'question'
    | 'heartbeat'
  threadId: string | null
  payload: string | null
  sequence: number
  createdAt: number | null
  senderPaneKey: string | null
  questionDispatchId?: string | null
}

export type BotChatMessageMapJournal = {
  items: readonly AgentJournalRenderItem[]
  submissions: readonly AgentJournalSubmission[]
}

export type BotChatMessageMapPage = {
  botId: string
  botName: string
  chatId: string
  chatTitle: string
  transfers: MessageMapTransfer[]
}

export type BuildBotChatMessageMapInput = {
  bot: BotChatMessageMapBot
  chatId: string
  chatTitle: string
  botHandles: readonly string[]
  botPaneKeys: readonly string[]
  botRunIds: readonly string[]
  dispatches: readonly BotChatMessageMapDispatch[]
  messages: readonly BotChatMessageMapMail[]
  journal: BotChatMessageMapJournal
}
