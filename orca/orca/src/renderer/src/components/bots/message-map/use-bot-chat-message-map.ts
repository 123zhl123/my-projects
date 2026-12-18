import { useCallback, useEffect, useMemo, useState } from 'react'
import { botTarget, callBotRpc } from '@/lib/bot-hosts'
import { onBotsChanged } from '@/lib/bots-changed-window-event'
import { useOrchestrationSessionsWorkers } from '@/lib/orchestration-session-workers'
import type { Bot } from '../../../../../shared/bot-types'
import { BOT_WORK_KINDS } from '../../../../../shared/bots/bot-change-scope'
import type { BotChatMessageMapPage } from '../../../../../shared/bots/bot-chat-message-map'

const LIVE_POLL_MS = 3_000

type ScopedReadState = {
  scopeKey: string
  page: BotChatMessageMapPage | null
  error: string | null
  loading: boolean
}

export function useBotChatMessageMap(bot: Bot, chatId: string, isVisible: boolean) {
  const scopeKey = `${bot.hostId}:${bot.id}:${chatId}`
  const [state, setState] = useState<ScopedReadState>({
    scopeKey,
    page: null,
    error: null,
    loading: false
  })
  const [reloadToken, setReloadToken] = useState(0)

  const target = useMemo(() => botTarget({ hostId: bot.hostId }), [bot.hostId])
  const sessionIds = useMemo(() => [chatId], [chatId])
  const workersBySession = useOrchestrationSessionsWorkers(target, sessionIds, {
    visible: isVisible
  })
  const workersSignature = useMemo(() => {
    const list = workersBySession.get(chatId) ?? []
    return list
      .map(
        (worker) =>
          `${worker.dispatchId}:${worker.state}:${worker.pendingQuestion ? 1 : 0}:${worker.settledAt ?? ''}`
      )
      .join('|')
  }, [workersBySession, chatId])

  const refresh = useCallback(() => {
    setReloadToken((value) => value + 1)
  }, [])

  useEffect(() => {
    if (!isVisible) {
      return
    }
    let closed = false
    let reading = false
    let again = false
    const read = async () => {
      if (reading) {
        again = true
        return
      }
      reading = true
      setState((current) =>
        current.scopeKey === scopeKey
          ? { ...current, loading: true }
          : { scopeKey, page: null, error: null, loading: true }
      )
      do {
        again = false
        try {
          const next = await callBotRpc<BotChatMessageMapPage>(
            { hostId: bot.hostId },
            'bots.chatMessageMap',
            { botId: bot.id, chatId }
          )
          if (closed) {
            return
          }
          setState({ scopeKey, page: next, error: null, loading: false })
        } catch (cause) {
          if (!closed) {
            setState((current) => ({
              scopeKey,
              page: current.scopeKey === scopeKey ? current.page : null,
              error: String(cause),
              loading: false
            }))
          }
        }
      } while (again && !closed)
      reading = false
    }

    const stop = onBotsChanged(
      () => {
        void read()
      },
      bot.hostId,
      { botId: bot.id, kinds: BOT_WORK_KINDS }
    )
    void read()
    return () => {
      closed = true
      stop()
    }
  }, [scopeKey, bot.hostId, bot.id, chatId, isVisible, reloadToken, workersSignature])

  const page = state.scopeKey === scopeKey ? state.page : null
  const error = state.scopeKey === scopeKey ? state.error : null
  const loading = state.scopeKey === scopeKey ? state.loading : isVisible

  const hasActiveTransfer = Boolean(
    page?.transfers.some((transfer) => transfer.status === 'running' || transfer.status === 'waiting')
  )
  useEffect(() => {
    if (!isVisible || !hasActiveTransfer) {
      return
    }
    const timer = setInterval(() => {
      setReloadToken((value) => value + 1)
    }, LIVE_POLL_MS)
    return () => clearInterval(timer)
  }, [isVisible, hasActiveTransfer])

  return { page, error, loading, refresh }
}
