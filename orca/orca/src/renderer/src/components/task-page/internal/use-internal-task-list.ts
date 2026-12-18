import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  InternalTask,
  InternalTaskListRequest,
  InternalTaskListResult
} from '../../../../../shared/work-items/internal-task-types'

export function useInternalTaskList(request: InternalTaskListRequest, repoKey: string) {
  const [result, setResult] = useState<InternalTaskListResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const generation = useRef(0)
  const requestKey = JSON.stringify({ request, repoKey })
  const load = useCallback(
    async (nextPage = 1) => {
      const current = ++generation.current
      setLoading(true)
      setError(null)
      try {
        const currentRequest = (JSON.parse(requestKey) as { request: InternalTaskListRequest })
          .request
        const response = await window.api.internalTasks.list({
          ...currentRequest,
          page: nextPage
        })
        if (current !== generation.current) {
          return
        }
        setResult((previous) => ({
          ...response,
          items: [
            ...new Map(
              (nextPage === 1
                ? response.items
                : [...(previous?.items ?? []), ...response.items]
              ).map((item: InternalTask) => [`${item.provider}:${item.project}:${item.id}`, item])
            ).values()
          ]
        }))
        setPage(nextPage)
      } catch (failure) {
        if (current === generation.current) {
          setError(failure instanceof Error ? failure.message : '任务读取失败')
        }
      } finally {
        if (current === generation.current) {
          setLoading(false)
        }
      }
    },
    [requestKey]
  )
  useEffect(() => {
    const pending = generation
    setResult(null)
    setPage(1)
    void load()
    return () => {
      pending.current++
    }
  }, [load])
  return { result, loading, error, refresh: () => load(), loadMore: () => load(page + 1) }
}
