import './assets/main.css'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import MessageMapWindow from './components/bots/message-map/MessageMapWindow'
import type { MessageMapWindowSnapshot } from '../../shared/bots/message-map-window'

function NativeMessageMap() {
  const [snapshot, setSnapshot] = useState<MessageMapWindowSnapshot | null>(null)
  useEffect(() => {
    const stop = window.messageMapWindow.onSnapshot(setSnapshot)
    void window.messageMapWindow.request()
    return stop
  }, [])
  useEffect(() => {
    document.title = snapshot?.title ? `消息地图 · ${snapshot.title}` : '消息地图'
  }, [snapshot?.title])
  return (
    <MessageMapWindow
      key={snapshot?.key ?? 'loading'}
      snapshot={snapshot}
      onClose={() => {
        void window.messageMapWindow.close()
      }}
      onEarlier={() => {
        if (snapshot) {
          void window.messageMapWindow.earlier(snapshot.key)
        }
      }}
      onRefresh={() => {
        if (snapshot) {
          void window.messageMapWindow.navigate({ kind: 'refresh', key: snapshot.key })
        }
      }}
      onSelectWorker={(dispatchId) => {
        if (snapshot) {
          void window.messageMapWindow.navigate({
            kind: 'worker',
            key: snapshot.key,
            dispatchId
          })
        }
      }}
      onOpenChat={() => {
        if (snapshot) {
          void window.messageMapWindow.navigate({ kind: 'main-chat', key: snapshot.key })
        }
      }}
    />
  )
}
const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <StrictMode>
      <NativeMessageMap />
    </StrictMode>
  )
}
