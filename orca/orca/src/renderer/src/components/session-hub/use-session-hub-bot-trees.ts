import { useCallback, useEffect, useRef, useState } from 'react'
import { readBotHostState } from '@/lib/bot-catalog-snapshot'
import { botRefKey, callBotRpc } from '@/lib/bot-hosts'
import { onBotsChanged } from '@/lib/bots-changed-window-event'
import { botChatTreeHostRead } from '@/components/bots/use-bot-chat-tree'
import type { Bot } from '../../../../shared/bot-types'
import type {
  BotChatTreeChat,
  BotChatTreeRead,
  BotChatTreeWorker
} from '../../../../shared/bots/bot-chat-tree'
import { botChatTreeCursor, mergeShownFinished } from '../../../../shared/bots/bot-chat-tree-model'

const MAX_EXTRA_WORKER_PAGES = 12

export function sessionHubBotChatKey(bot: Pick<Bot, 'hostId' | 'id'>, chatId: string): string {
  return `${bot.hostId}\u0000${bot.id}\u0000${chatId}`
}

function snapshotBotTreesByKey(orderedBots: readonly Bot[]): ReadonlyMap<string, BotChatTreeRead> {
  const map = new Map<string, BotChatTreeRead>()
  for (const bot of orderedBots) {
    const key = botRefKey(bot)
    const snapshot = botChatTreeHostRead.snapshot(key)
    if (snapshot) {
      map.set(key, snapshot)
    }
  }
  return map
}

export function useSessionHubBotTrees(open: boolean, orderedBots: readonly Bot[]) {
  const [rawTreesByBotKey, setRawTreesByBotKey] = useState<ReadonlyMap<string, BotChatTreeRead>>(
    () => snapshotBotTreesByKey(orderedBots)
  )
  const [extraFinishedByChatKey, setExtraFinishedByChatKey] = useState<
    Record<string, BotChatTreeWorker[]>
  >({})
  const [loadingWorkersForKey, setLoadingWorkersForKey] = useState<string | null>(null)
  const loadedFullWorkersRef = useRef(new Set<string>())
  const loadingWorkersRef = useRef(new Set<string>())

  useEffect(() => {
    if (!open || orderedBots.length === 0) {
      return
    }
    const sync = (): void => setRawTreesByBotKey(snapshotBotTreesByKey(orderedBots))
    const unsubs: (() => void)[] = []
    for (const bot of orderedBots) {
      if (readBotHostState(bot.hostId) === 'offline') {
        continue
      }
      const ref = { hostId: bot.hostId, id: bot.id }
      unsubs.push(botChatTreeHostRead.subscribe(ref, sync))
      unsubs.push(
        onBotsChanged(() => botChatTreeHostRead.request(ref), bot.hostId, {
          botId: bot.id,
          kinds: botChatTreeHostRead.kinds
        })
      )
      botChatTreeHostRead.request(ref)
    }
    sync()
    return () => {
      for (const unsub of unsubs) {
        unsub()
      }
    }
  }, [open, orderedBots])

  useEffect(() => {
    if (!open) {
      loadedFullWorkersRef.current.clear()
      loadingWorkersRef.current.clear()
      setExtraFinishedByChatKey({})
      setLoadingWorkersForKey(null)
    }
  }, [open])

  const ensureAllWorkersLoaded = useCallback(
    (bot: Bot, chat: BotChatTreeChat) => {
      if (!open || chat.finishedTotal <= chat.finished.length) {
        return
      }
      const key = sessionHubBotChatKey(bot, chat.chatId)
      if (loadedFullWorkersRef.current.has(key) || loadingWorkersRef.current.has(key)) {
        return
      }
      loadingWorkersRef.current.add(key)
      setLoadingWorkersForKey(key)
      void (async () => {
        try {
          let collected: BotChatTreeWorker[] = [...chat.finished]
          for (let pageIndex = 0; pageIndex < MAX_EXTRA_WORKER_PAGES; pageIndex += 1) {
            if (collected.length >= chat.finishedTotal) {
              break
            }
            const last = collected.at(-1)
            const response = await callBotRpc<BotChatTreeRead>(
              { hostId: bot.hostId },
              'bots.chatTree',
              {
                botId: bot.id,
                chatId: chat.chatId,
                ...(last ? { finishedAfter: botChatTreeCursor(last) } : {})
              }
            )
            const page = response.chats[0]
            if (!page || page.finished.length === 0) {
              break
            }
            const merged = mergeShownFinished(collected, page.finished)
            if (merged.length <= collected.length) {
              break
            }
            collected = merged
          }
          loadedFullWorkersRef.current.add(key)
          setExtraFinishedByChatKey((current) => ({ ...current, [key]: collected }))
        } catch (error) {
          console.error('[session-hub] failed to load full worker history:', error)
        } finally {
          loadingWorkersRef.current.delete(key)
          setLoadingWorkersForKey((current) => (current === key ? null : current))
        }
      })()
    },
    [open]
  )

  return {
    rawTreesByBotKey,
    extraFinishedByChatKey,
    loadingWorkersForKey,
    ensureAllWorkersLoaded
  }
}
