import { useEffect, useState } from 'react'
import { callBotGroupRpc } from '@/lib/bot-group-rpc'
import { onBotsChanged } from '@/lib/bots-changed-window-event'
import { botGroupRoomConcerned } from '../../../../../shared/bots/bot-change-scope'
import {
  mergeMessageMapTransfers,
  type BotGroupMessageMapPage
} from '../../../../../shared/bots/bot-group-message-map'
import type { GroupMessageMapRequest } from './message-map-open'

export function useMessageMap(request: GroupMessageMapRequest) {
  const [page, setPage] = useState<BotGroupMessageMapPage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [earlier, setEarlier] = useState<number | undefined>()
  const {
    group: { id, hostId },
    threadId
  } = request
  useEffect(() => {
    let closed = false
    let reading = false
    let again = false
    const read = async () => {
      if (reading) {
        again = true
        return
      }
      reading = true
      do {
        again = false
        try {
          const next = await callBotGroupRpc<BotGroupMessageMapPage>(
            { hostId },
            'bots.groups.messageMap',
            { groupId: id, threadId }
          )
          if (closed) {
            return
          }
          setPage((current) =>
            current
              ? {
                  ...current,
                  group: next.group,
                  transfers: mergeMessageMapTransfers(current.transfers, next.transfers)
                }
              : next
          )
          setError(null)
        } catch (cause) {
          if (!closed) {
            setError(String(cause))
          }
        }
      } while (again && !closed)
      reading = false
    }
    const stop = onBotsChanged(
      (_host, scope) => {
        if (botGroupRoomConcerned(scope, id)) {
          void read()
        }
      },
      hostId,
      { kinds: ['groups'] }
    )
    void read()
    return () => {
      closed = true
      stop()
    }
  }, [id, hostId, threadId])
  useEffect(() => {
    if (earlier === undefined) {
      return
    }
    let closed = false
    setLoading(true)
    void callBotGroupRpc<BotGroupMessageMapPage>({ hostId }, 'bots.groups.messageMap', {
      groupId: id,
      threadId,
      beforeSequence: earlier
    })
      .then((next) => {
        if (!closed) {
          setPage((current) =>
            current
              ? { ...next, transfers: mergeMessageMapTransfers(next.transfers, current.transfers) }
              : next
          )
          setError(null)
        }
      })
      .catch((cause) => {
        if (!closed) {
          setError(String(cause))
        }
      })
      .finally(() => {
        if (!closed) {
          setLoading(false)
          setEarlier(undefined)
        }
      })
    return () => {
      closed = true
    }
  }, [id, hostId, threadId, earlier])
  return {
    page,
    error,
    loading,
    loadEarlier: () => {
      if (!loading && page?.hasEarlier && page.beforeSequence !== null) {
        setEarlier(page.beforeSequence)
      }
    }
  }
}
