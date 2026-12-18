import { useEffect, useState } from 'react'
import { readBotHostState } from '@/lib/bot-catalog-snapshot'
import { botRefKey } from '@/lib/bot-hosts'
import { onBotsChanged } from '@/lib/bots-changed-window-event'
import { botItemsHostRead, type BotItemsRead } from '@/components/bots/items/use-bot-items'
import type { Bot } from '../../../../shared/bot-types'

function snapshotBotItemsByKey(orderedBots: readonly Bot[]): ReadonlyMap<string, BotItemsRead> {
  const map = new Map<string, BotItemsRead>()
  for (const bot of orderedBots) {
    const key = botRefKey(bot)
    const snapshot = botItemsHostRead.snapshot(key)
    if (snapshot) {
      map.set(key, snapshot)
    }
  }
  return map
}

export function useSessionHubBotItems(
  open: boolean,
  orderedBots: readonly Bot[]
): ReadonlyMap<string, BotItemsRead> {
  const [itemsReadByBotKey, setItemsReadByBotKey] = useState<ReadonlyMap<string, BotItemsRead>>(
    () => snapshotBotItemsByKey(orderedBots)
  )

  useEffect(() => {
    if (!open || orderedBots.length === 0) {
      return
    }
    const sync = (): void => setItemsReadByBotKey(snapshotBotItemsByKey(orderedBots))
    const unsubs: (() => void)[] = []
    for (const bot of orderedBots) {
      if (readBotHostState(bot.hostId) === 'offline') {
        continue
      }
      const ref = { hostId: bot.hostId, id: bot.id }
      unsubs.push(botItemsHostRead.subscribe(ref, sync))
      unsubs.push(
        onBotsChanged(
          (_host, scope) => botItemsHostRead.request(ref, botItemsHostRead.partsOf(scope, ref)),
          bot.hostId,
          { botId: bot.id, kinds: botItemsHostRead.kinds }
        )
      )
      botItemsHostRead.request(ref)
    }
    sync()
    return () => {
      for (const unsub of unsubs) {
        unsub()
      }
    }
  }, [open, orderedBots])

  return itemsReadByBotKey
}
