import { readMatterWindow } from './matter-collection-history'
import type { MatterCollectionConfig } from '../../shared/work-items/matter-collection-types'
import type { MatterCollectionStore } from './matter-collection-store'
import { dwsRecord, readCollectionDws } from './matter-collection-dws'
import { collectMatterTodos } from './matter-todo-acquisition'

export async function collectMatterHistory(
  config: MatterCollectionConfig,
  database: MatterCollectionStore,
  signal: AbortSignal,
  onStage: (stage: string) => void
): Promise<void> {
  const account = dwsRecord(await readCollectionDws(config.profile, ['auth', 'status'], signal))
  if (!account.authenticated || `${account.corp_id}:${account.user_id}` !== config.profile) {
    throw new Error('DWS 登录账号不匹配，请重新配置')
  }
  const until = Date.now()
  for (const source of config.sources.filter((source) => source.scheduled || source.realtime)) {
    signal.throwIfAborted()
    onStage(`读取 ${source.name}`)
    const from = Math.max(config.startAt, (source.through ?? config.startAt) - 30 * 60000)
    const end = Math.min(until, from + 86400000)
    try {
      if (source.kind === 'todo') {
        await collectMatterTodos(config.profile, database, signal)
      } else if (from < end) {
        await readMatterWindow(
          config.profile,
          source,
          from,
          end,
          (messages) => database.ingest(messages),
          signal
        )
      }
      source.through = source.kind === 'todo' ? until : Math.max(source.through ?? 0, end)
      source.lastSuccessAt = Date.now()
      source.error = undefined
    } catch (error) {
      signal.throwIfAborted()
      source.error = error instanceof Error ? error.message : '读取失败'
    }
    database.configure(config)
  }
}
