import { Suspense } from 'react'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { useMessageMapRequest } from './message-map-open'
import { RecoverableRenderErrorBoundary } from '../../error-boundaries/RecoverableRenderErrorBoundary'

const MessageMapPublisher = lazyWithRetry(() => import('./MessageMapPublisher'))

export function MessageMapHost(): React.JSX.Element | null {
  const request = useMessageMapRequest()
  if (!request) {
    return null
  }
  return (
    <RecoverableRenderErrorBoundary
      boundaryId="bots.message-map"
      surface="overlay"
      resetKey={request.key}
      title="消息地图加载失败"
      description="关闭地图后可以重新打开。"
    >
      <Suspense fallback={null}>
        <MessageMapPublisher key={request.key} request={request} />
      </Suspense>
    </RecoverableRenderErrorBoundary>
  )
}
