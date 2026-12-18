import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import { useBots } from '@/lib/bot-catalog'
import { useBotAvatarLook } from '../bot-avatar-image'
import { botNameColor } from '../bot-name-color'
import { botChatViewKey, setBotChatViewMode } from '../bot-chat-view-mode'
import { openBotSession } from '../bot-session-open'
import { botFallback } from '../../../../../shared/bots/bot-avatar-fallback'
import {
  messageMapActorKey,
  type MessageMapTransfer
} from '../../../../../shared/bots/bot-group-message-map'
import {
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import type {
  MessageMapNavigateAction,
  MessageMapPicture,
  MessageMapWindowSnapshot
} from '../../../../../shared/bots/message-map-window'
import type { Bot } from '../../../../../shared/bot-types'
import {
  closeMessageMap,
  type GroupMessageMapRequest,
  type MessageMapRequest,
  type PrivateMessageMapRequest
} from './message-map-open'
import { useMessageMap } from './use-message-map'
import { useBotChatMessageMap } from './use-bot-chat-message-map'
import MessageMapWindow from './MessageMapWindow'

type PictureBot = Parameters<typeof useBotAvatarLook>[0] & Pick<Bot, 'name'> & { nameColor: string }

function PicturePublisher({
  id,
  bot,
  report
}: {
  id: string
  bot: PictureBot
  report: (id: string, picture: MessageMapPicture) => void
}) {
  const { src, outfit } = useBotAvatarLook(bot)
  const fallback = botFallback(bot)
  useEffect(() => {
    report(id, { src, outfit, fallback, nameColor: bot.nameColor })
  }, [id, src, outfit, fallback, bot.nameColor, report])
  return null
}

function useTransferActorPictures(
  transfers: readonly MessageMapTransfer[],
  fallbackHostId: ExecutionHostId
): {
  actors: [string, PictureBot][]
  pictures: Record<string, MessageMapPicture>
  report: (id: string, picture: MessageMapPicture) => void
} {
  const bots = useBots()
  const [pictures, setPictures] = useState<Record<string, MessageMapPicture>>({})
  const actors = useMemo(() => {
    const found = new Map<string, PictureBot>()
    for (const transfer of transfers) {
      for (const actor of [transfer.from, transfer.to]) {
        if (actor.kind !== 'bot') {
          continue
        }
        const hostId = actor.environmentId
          ? toRuntimeExecutionHostId(actor.environmentId)
          : fallbackHostId
        found.set(messageMapActorKey(actor), {
          ...(bots.find((bot) => bot.id === actor.botId && bot.hostId === hostId) ?? {
            id: actor.botId,
            name: actor.botName,
            avatar: actor.avatar,
            avatarColor: actor.avatarColor,
            avatarOutfit: actor.avatarOutfit,
            hostId
          }),
          nameColor: botNameColor(
            actor.environmentId ? `runtime:${actor.environmentId}:${actor.botId}` : actor.botId
          )
        })
      }
    }
    return [...found]
  }, [transfers, bots, fallbackHostId])
  const report = useCallback(
    (id: string, picture: MessageMapPicture) =>
      setPictures((current) => {
        const before = current[id]
        return before?.src === picture.src &&
          before?.fallback === picture.fallback &&
          before?.nameColor === picture.nameColor &&
          before?.outfit === picture.outfit
          ? current
          : { ...current, [id]: picture }
      }),
    []
  )
  return { actors, pictures, report }
}

function MessageMapWindowBridge({
  requestKey,
  requestTitle,
  openNonce,
  snapshot,
  actors,
  report,
  onEarlier,
  onNavigate
}: {
  requestKey: string
  requestTitle: string
  openNonce: number
  snapshot: MessageMapWindowSnapshot
  actors: [string, PictureBot][]
  report: (id: string, picture: MessageMapPicture) => void
  onEarlier: () => void
  onNavigate?: (action: MessageMapNavigateAction) => void
}): React.JSX.Element {
  const current = useRef(snapshot)
  current.current = snapshot
  const earlierRef = useRef(onEarlier)
  earlierRef.current = onEarlier
  const navigateRef = useRef(onNavigate)
  navigateRef.current = onNavigate
  const api = window.api.messageMap

  useEffect(() => {
    if (!api) {
      return
    }
    const stopRequested = api.onRequested(() => {
      void api.publish(current.current)
    })
    const stopEarlier = api.onEarlier((key) => {
      if (key === requestKey) {
        earlierRef.current()
      }
    })
    const stopNavigate = api.onNavigate((action) => {
      if (action.key === requestKey) {
        navigateRef.current?.(action)
      }
    })
    const stopClosed = api.onClosed((key) => {
      if (key === requestKey) {
        closeMessageMap()
      }
    })
    return () => {
      stopRequested()
      stopEarlier()
      stopNavigate()
      stopClosed()
    }
  }, [api, requestKey])

  useEffect(() => {
    if (!api) {
      return
    }
    void api
      .open({ key: requestKey, title: requestTitle })
      .then(() => api.publish(current.current))
      .catch((cause) => {
        toast.error(`无法打开消息地图：${String(cause)}`)
        closeMessageMap()
      })
  }, [api, requestKey, requestTitle, openNonce])

  useEffect(() => {
    if (api) {
      void api.publish(snapshot)
    }
  }, [api, snapshot])

  return (
    <>
      {actors.map(([id, bot]) => (
        <PicturePublisher key={id} id={id} bot={bot} report={report} />
      ))}
      {!api
        ? createPortal(
            <div className="message-map-web-fallback">
              <MessageMapWindow
                snapshot={snapshot}
                onClose={closeMessageMap}
                onEarlier={onEarlier}
                onRefresh={
                  onNavigate
                    ? () => onNavigate({ kind: 'refresh', key: requestKey })
                    : undefined
                }
                onSelectWorker={
                  onNavigate
                    ? (dispatchId) => onNavigate({ kind: 'worker', key: requestKey, dispatchId })
                    : undefined
                }
                onOpenChat={
                  onNavigate
                    ? () => onNavigate({ kind: 'main-chat', key: requestKey })
                    : undefined
                }
              />
            </div>,
            document.body
          )
        : null}
    </>
  )
}

function GroupMessageMapPublisher({ request }: { request: GroupMessageMapRequest }) {
  const { page, error, loading, loadEarlier } = useMessageMap(request)
  const transfers = useMemo(() => page?.transfers ?? [], [page?.transfers])
  const { actors, pictures, report } = useTransferActorPictures(transfers, request.group.hostId)
  const title =
    page?.group.threads?.find((thread) => thread.id === request.threadId)?.title ?? request.title
  const snapshot: MessageMapWindowSnapshot = useMemo(
    () => ({
      key: request.key,
      scope: 'group',
      title,
      transfers,
      pictures,
      hasEarlier: page?.hasEarlier ?? false,
      loading: !page || loading,
      error
    }),
    [request.key, title, transfers, pictures, page, loading, error]
  )
  return (
    <MessageMapWindowBridge
      requestKey={request.key}
      requestTitle={title}
      openNonce={request.openNonce}
      snapshot={snapshot}
      actors={actors}
      report={report}
      onEarlier={loadEarlier}
    />
  )
}

function PrivateMessageMapPublisher({ request }: { request: PrivateMessageMapRequest }) {
  const { page, error, loading, refresh } = useBotChatMessageMap(request.bot, request.chatId, true)
  const transfers = useMemo(() => page?.transfers ?? [], [page?.transfers])
  const { actors, pictures, report } = useTransferActorPictures(transfers, request.bot.hostId)
  const title = `${request.bot.name} · ${request.chatTitle}`
  const snapshot: MessageMapWindowSnapshot = useMemo(
    () => ({
      key: request.key,
      scope: 'private',
      title,
      transfers,
      pictures,
      hasEarlier: false,
      loading: !page || loading,
      error
    }),
    [request.key, title, transfers, pictures, page, loading, error]
  )
  const handleNavigate = useCallback(
    (action: MessageMapNavigateAction) => {
      if (action.kind === 'refresh') {
        refresh()
        return
      }
      const viewKey = botChatViewKey(request.bot.hostId, request.bot.id, request.chatId)
      if (action.kind === 'worker') {
        setBotChatViewMode(viewKey, { kind: 'worker', dispatchId: action.dispatchId })
        openBotSession(request.bot, request.chatId, { preserveViewMode: true })
        return
      }
      if (action.kind === 'main-chat') {
        setBotChatViewMode(viewKey, { kind: 'chat' })
        openBotSession(request.bot, request.chatId)
      }
    },
    [refresh, request.bot, request.chatId]
  )
  return (
    <MessageMapWindowBridge
      requestKey={request.key}
      requestTitle={title}
      openNonce={request.openNonce}
      snapshot={snapshot}
      actors={actors}
      report={report}
      onEarlier={() => undefined}
      onNavigate={handleNavigate}
    />
  )
}

export default function MessageMapPublisher({ request }: { request: MessageMapRequest }) {
  if (request.kind === 'private') {
    return <PrivateMessageMapPublisher request={request} />
  }
  return <GroupMessageMapPublisher request={request} />
}
