import { defaultMatterCollectionConfig } from './matter-collection-config-validation'
import { planConversationAnalysisUpgrade } from './matter-conversation-upgrade'
import { MATTER_COLLECTION_SCHEMA_SQL } from './matter-collection-schema'
import {
  applyMatterExtractions,
  applyMatterUpdate,
  type MatterUpdateInput
} from './matter-extraction-commit'
import { expandMatterReferences } from './matter-message-references'
import type { MatterTodo } from '../../shared/work-items/matter-todo-source'
import { applyMatterTodo, matterTodoId } from './matter-todo-mapping'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import SyncDatabase from '../sqlite/sync-database'
import { hardenSqliteDatabaseFiles } from '../sqlite/harden-database-files'
import type {
  CollectedMatter,
  MatterCategory,
  MatterCollectionConfig,
  MatterEvidence
} from '../../shared/work-items/matter-collection-types'

export type CollectedMessage = MatterEvidence & { profile: string; kind: 'group' | 'direct' }
export type MatterExtraction = {
  title?: string
  content: string
  category?: MatterCategory
  people?: string[]
  sourceKeys: string[]
  existingId?: string
  expectedRevision?: number
  mergeIds?: string[]
  mergeRevisions?: Record<string, number>
}

export class MatterCollectionStore {
  private readonly db: SyncDatabase

  constructor(file: string) {
    if (file !== ':memory:') {
      mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    }
    this.db = new SyncDatabase(file)
    this.db.exec(MATTER_COLLECTION_SCHEMA_SQL)
    hardenSqliteDatabaseFiles(file)
  }

  hasConfig(): boolean {
    return Boolean(this.db.prepare('SELECT 1 FROM collection_config WHERE id=1').get())
  }

  config(): MatterCollectionConfig {
    const row = this.db.prepare('SELECT payload FROM collection_config WHERE id=1').get()
    return row ? JSON.parse(String(row.payload)) : defaultMatterCollectionConfig()
  }

  configure(config: MatterCollectionConfig): void {
    this.db
      .prepare(
        'INSERT INTO collection_config VALUES(1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload'
      )
      .run(JSON.stringify(config))
  }

  ingest(messages: CollectedMessage[]): void {
    this.transaction(() => {
      const insert = this.db.prepare(
        'INSERT OR IGNORE INTO collection_messages(profile,message_key,payload,sent_at) VALUES(?,?,?,?)'
      )
      for (const message of messages) {
        insert.run(message.profile, message.key, JSON.stringify(message), message.sentAt)
      }
    })
  }

  pending(profile: string, limit = 16, sourceIds?: string[], now = Date.now()): CollectedMessage[] {
    if (sourceIds?.length === 0) {
      return []
    }
    const filter = sourceIds
      ? ` AND json_extract(payload,'$.conversationId') IN (${sourceIds.map(() => '?').join(',')})`
      : ''
    return this.db
      .prepare(
        `SELECT payload FROM collection_messages m WHERE profile=? AND processed=0${filter}
          AND NOT EXISTS (SELECT 1 FROM collection_message_retries r
            WHERE r.profile=m.profile AND r.message_key=m.message_key AND r.retry_at>?)
          ORDER BY sent_at,message_key LIMIT ?`
      )
      .all(profile, ...(sourceIds ?? []), now, limit)
      .map((row) => JSON.parse(String(row.payload)))
  }

  pendingCount(profile: string): number {
    return Number(
      this.db
        .prepare(
          'SELECT COUNT(*) AS count FROM collection_messages WHERE profile=? AND processed=0'
        )
        .get(profile)?.count ?? 0
    )
  }

  deferredCount(profile: string): number {
    return Number(
      this.db
        .prepare(`SELECT COUNT(*) AS count FROM collection_message_retries r
      JOIN collection_messages m ON m.profile=r.profile AND m.message_key=r.message_key
      WHERE r.profile=? AND m.processed=0`)
        .get(profile)?.count ?? 0
    )
  }

  deferMessage(message: CollectedMessage, error: string, now = Date.now()): void {
    const attempts =
      Number(
        this.db
          .prepare(
            'SELECT attempts FROM collection_message_retries WHERE profile=? AND message_key=?'
          )
          .get(message.profile, message.key)?.attempts ?? 0
      ) + 1
    const retryAt = now + Math.min(30 * 60000, 5 * 60000 * 2 ** Math.min(attempts - 1, 3))
    this.db
      .prepare(`INSERT INTO collection_message_retries VALUES(?,?,?,?,?)
      ON CONFLICT(profile,message_key) DO UPDATE SET attempts=excluded.attempts,
      retry_at=excluded.retry_at,last_error=excluded.last_error`)
      .run(message.profile, message.key, attempts, retryAt, error.slice(0, 1000))
  }

  context(
    profile: string,
    conversationId: string,
    before: number,
    limit = 20,
    excludeKeys: string[] = []
  ): CollectedMessage[] {
    const exclusion = excludeKeys.length
      ? ` AND message_key NOT IN (${excludeKeys.map(() => '?').join(',')})`
      : ''
    return this.db
      .prepare(`SELECT payload FROM collection_messages WHERE profile=? AND json_extract(payload,'$.conversationId')=?
      AND sent_at<=?${exclusion} ORDER BY sent_at DESC,message_key DESC LIMIT ?`)
      .all(profile, conversationId, before, ...excludeKeys, limit)
      .map((row) => JSON.parse(String(row.payload)))
      .toReversed()
  }

  message(
    profile: string,
    conversationId: string,
    messageId: string
  ): CollectedMessage | undefined {
    const row = this.db
      .prepare(`SELECT payload FROM collection_messages WHERE profile=? AND json_extract(payload,'$.conversationId')=?
      AND json_extract(payload,'$.messageId')=? LIMIT 1`)
      .get(profile, conversationId, messageId)
    return row ? JSON.parse(String(row.payload)) : undefined
  }

  expandEvidence(messages: CollectedMessage[]): CollectedMessage[] {
    return expandMatterReferences(messages, (message, id) =>
      this.message(message.profile, message.conversationId, id)
    )
  }

  prepareConversationAnalysis(profile: string, sourceIds: string[]): void {
    if (
      !sourceIds.length ||
      Number(
        this.db
          .prepare('SELECT version FROM collection_analysis_versions WHERE profile=?')
          .get(profile)?.version ?? 0
      ) >= 2
    ) {
      return
    }
    const messages = this.db
      .prepare('SELECT payload FROM collection_messages WHERE profile=?')
      .all(profile)
      .map((row) => JSON.parse(String(row.payload)) as CollectedMessage)
    const plan = planConversationAnalysisUpgrade(
      profile,
      sourceIds,
      messages,
      this.items(profile),
      (rows) => this.expandEvidence(rows)
    )
    this.transaction(() => {
      plan.completed.forEach((item) => this.put(profile, item))
      const requeue = this.db.prepare(
        'UPDATE collection_messages SET processed=0 WHERE profile=? AND message_key=?'
      )
      for (const key of plan.requeueKeys) {
        requeue.run(profile, key)
      }
      this.db
        .prepare(
          'INSERT INTO collection_analysis_versions VALUES(?,2) ON CONFLICT(profile) DO UPDATE SET version=2'
        )
        .run(profile)
    })
  }

  items(profile: string): CollectedMatter[] {
    return this.db
      .prepare('SELECT payload FROM collection_matters WHERE profile=?')
      .all(profile)
      .map((row) => JSON.parse(String(row.payload)) as CollectedMatter)
      .sort((a, b) => b.updatedAt - a.updatedAt)
  }

  item(profile: string, id: string): CollectedMatter {
    const row = this.db
      .prepare('SELECT payload FROM collection_matters WHERE profile=? AND id=?')
      .get(profile, id)
    if (!row) {
      throw new Error('事项不存在')
    }
    return JSON.parse(String(row.payload))
  }

  update(profile: string, input: MatterUpdateInput): CollectedMatter {
    const item = applyMatterUpdate(this.item(profile, input.id), input)
    this.put(profile, item)
    return item
  }

  syncTodo(profile: string, todo: MatterTodo): void {
    this.transaction(() => {
      const row = this.db
        .prepare('SELECT payload FROM collection_matters WHERE profile=? AND id=?')
        .get(profile, matterTodoId(profile, todo.taskId))
      const existing: CollectedMatter | undefined = row
        ? JSON.parse(String(row.payload))
        : undefined
      const item = applyMatterTodo(profile, todo, existing)
      if (item) {
        this.put(profile, item)
      }
    })
  }

  commitExtraction(
    profile: string,
    batch: CollectedMessage[],
    decisions: MatterExtraction[],
    evidence: CollectedMessage[] = batch
  ): void {
    if (
      batch.some((message) => message.profile !== profile) ||
      evidence.some((message) => message.profile !== profile)
    ) {
      throw new Error('事项消息的账号不匹配')
    }
    const messages = new Map(evidence.map((message) => [message.key, message]))
    const completed = decisions.map((decision) => {
      if (decision.sourceKeys.some((key) => !messages.has(key))) {
        throw new Error('识别结果引用了本批之外的消息')
      }
      const sources = this.expandEvidence(decision.sourceKeys.map((key) => messages.get(key)!))
      sources.forEach((message) => messages.set(message.key, message))
      return { ...decision, sourceKeys: sources.map((message) => message.key) }
    })
    this.transaction(() => {
      for (const item of applyMatterExtractions(this.items(profile), batch, completed, [
        ...messages.values()
      ])) {
        this.put(profile, item)
      }
      const finish = this.db.prepare(
        'UPDATE collection_messages SET processed=1 WHERE profile=? AND message_key=?'
      )
      const clear = this.db.prepare(
        'DELETE FROM collection_message_retries WHERE profile=? AND message_key=?'
      )
      for (const message of batch) {
        finish.run(profile, message.key)
        clear.run(profile, message.key)
      }
    })
  }

  close(): void {
    this.db.close()
  }

  private put(profile: string, item: CollectedMatter): void {
    this.db
      .prepare(
        'INSERT INTO collection_matters VALUES(?,?,?) ON CONFLICT(profile,id) DO UPDATE SET payload=excluded.payload'
      )
      .run(profile, item.id, JSON.stringify(item))
  }

  private transaction(run: () => void): void {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      run()
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }
}
