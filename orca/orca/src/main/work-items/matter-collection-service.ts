import { collectMatterHistory } from './matter-collection-acquisition'
import { MatterMentionMonitor } from './matter-collection-subscription'
import { hasReadyMatterMessages, processPendingMatters } from './matter-collection-processing'
import { join } from 'node:path'
import type { Store } from '../persistence/loading-store/store'
import type { CommitMessageAgentEnvironmentResolvers } from '../text-generation/execution/commit-message-agent-environment'
import type {
  MatterCachedFile,
  MatterCollectionConfig,
  MatterCollectionSnapshot,
  MatterMediaAsset,
  MatterSource
} from '../../shared/work-items/matter-collection-types'
import { MatterCollectionStore } from './matter-collection-store'
import {
  isMatterCollectionConfigured,
  matterSourceErrors,
  parseMatterCollectionConfig
} from './matter-collection-config-validation'
import { MatterCollectionAgent } from './matter-collection-agent'
import {
  assertMatterProfileAuthenticated,
  dwsRecord,
  normalizeMatterMessage,
  searchMatterSources
} from './matter-collection-dws'
import { MatterFileManager } from './matter-collection-files'
import { MatterMediaLoader } from './matter-collection-media'
import {
  reorganizeCollectedMatter,
  suggestCollectedMatterEdit
} from './matter-collection-revisions'
import {
  loadInitialMatterConfig,
  matterSearchSchema,
  matterUpdateSchema,
  nextMatterScanAt,
  preserveMatterProgress
} from './matter-collection-validation'

export class MatterCollectionService {
  readonly database: MatterCollectionStore
  private readonly agent: MatterCollectionAgent
  private readonly abort = new AbortController()
  private config: MatterCollectionConfig
  private timer: ReturnType<typeof setInterval> | null = null
  private messageTimer: ReturnType<typeof setTimeout> | null = null
  private runAbort: AbortController | null = null
  private running = false
  private stage = ''
  private error = ''
  private realtimeStatus = '未启用'
  private lastScanAt?: number
  private nextScanAt?: number
  private readonly mentions: MatterMentionMonitor
  private readonly media: MatterMediaLoader
  private readonly files: MatterFileManager

  constructor(
    store: Pick<Store, 'getSettings' | 'getProfileStorageDirectory'>,
    private readonly changed: () => void,
    environment?: CommitMessageAgentEnvironmentResolvers
  ) {
    this.mentions = new MatterMentionMonitor(
      (value) => this.receiveMention(value),
      (status) => {
        this.realtimeStatus = status
        if (status === '监听中') {
          this.nextScanAt = Date.now()
        }
        this.changed()
      }
    )
    const directory = store.getProfileStorageDirectory()
    this.database = new MatterCollectionStore(join(directory, 'matter-collection.sqlite'))
    this.media = new MatterMediaLoader(this.database, join(directory, 'matter-media'))
    this.files = new MatterFileManager(this.database, join(directory, 'matter-files'))
    this.config = loadInitialMatterConfig(this.database, directory)
    this.agent = new MatterCollectionAgent(
      store,
      join(directory, 'matter-collection-agent'),
      environment,
      () => this.config
    )
  }

  start(): void {
    if (this.timer) {
      return
    }
    this.timer = setInterval(() => this.tick(), 60000)
    this.timer.unref()
    this.tick()
  }

  stop(): void {
    this.abort.abort()
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    this.disconnect()
    this.agent.stop()
  }

  snapshot(): MatterCollectionSnapshot {
    return {
      config: structuredClone(this.config),
      items: this.database.items(this.config.profile).filter((item) => !item.mergedInto),
      running: this.running,
      stage: this.stage,
      realtimeStatus: this.realtimeStatus,
      error: this.error,
      pendingMessages: this.database.pendingCount(this.config.profile),
      retryMessages: this.database.deferredCount(this.config.profile),
      lastScanAt: this.lastScanAt,
      nextScanAt: this.nextScanAt
    }
  }

  async configure(input: unknown): Promise<MatterCollectionSnapshot> {
    if (this.running) {
      throw new Error('请等待本轮检测结束后再修改来源')
    }
    const previous = this.config
    const config = parseMatterCollectionConfig(input)
    if (config.startAt > Date.now()) {
      throw new Error('首次回看时间不能晚于现在')
    }
    await assertMatterProfileAuthenticated(config.profile)
    this.abort.signal.throwIfAborted()
    if (this.running || previous !== this.config) {
      throw new Error('检测状态已变化，请刷新后再保存')
    }
    config.sources = preserveMatterProgress(config, previous)
    this.disconnect()
    this.config = config
    this.database.configure(config)
    this.error = ''
    this.nextScanAt = undefined
    this.changed()
    this.tick()
    return this.snapshot()
  }

  async searchSources(input: unknown): Promise<MatterSource[]> {
    const { kind, query } = matterSearchSchema.parse(input)
    return searchMatterSources(this.config.profile, kind, query)
  }

  update(input: unknown) {
    const item = this.database.update(this.config.profile, matterUpdateSchema.parse(input))
    this.changed()
    return item
  }

  async reorganize(input: unknown) {
    const updated = await reorganizeCollectedMatter(
      this.database,
      this.agent,
      () => this.config,
      input,
      this.abort.signal
    )
    this.changed()
    return updated
  }

  suggestEdit(input: unknown) {
    return suggestCollectedMatterEdit(
      this.database,
      this.agent,
      () => this.config,
      input,
      this.abort.signal
    )
  }

  loadMedia(input: unknown): Promise<MatterMediaAsset> {
    return this.media.load(this.config.profile, input, this.abort.signal)
  }
  getCachedFile(input: unknown): MatterCachedFile | null {
    return this.files.getCached(this.config.profile, input)
  }
  downloadFile(input: unknown): Promise<MatterCachedFile> {
    return this.files.download(this.config.profile, input, this.abort.signal)
  }

  private async runWithAbort(
    work: (signal: AbortSignal) => Promise<void>,
    fallbackError: string,
    onFinally?: () => void
  ): Promise<void> {
    const runAbort = new AbortController()
    this.runAbort = runAbort
    const signal = AbortSignal.any([this.abort.signal, runAbort.signal])
    this.running = true
    this.error = ''
    this.changed()
    try {
      await work(signal)
    } catch (error) {
      if (!signal.aborted) {
        this.error = error instanceof Error ? error.message : fallbackError
      }
    } finally {
      this.runAbort = null
      this.running = false
      this.stage = ''
      onFinally?.()
      this.changed()
    }
  }

  async scan(): Promise<void> {
    if (this.running) {
      return
    }
    if (!isMatterCollectionConfigured(this.config)) {
      throw new Error('请先配置本人身份和检测来源')
    }
    await this.runWithAbort(
      async (signal) => {
        const onStage = (stage: string): void => {
          this.stage = stage
          this.changed()
        }
        await collectMatterHistory(this.config, this.database, signal, onStage)
        await processPendingMatters(this.database, this.agent, this.config, signal, onStage)
        this.lastScanAt = Date.now()
        this.error = matterSourceErrors(this.config)
      },
      '事项检测失败',
      () => {
        this.nextScanAt = nextMatterScanAt(this.config)
      }
    )
  }

  setEnabled(enabled: boolean): MatterCollectionSnapshot {
    if (enabled && !isMatterCollectionConfigured(this.config)) {
      throw new Error('请先配置账号和检测来源')
    }
    this.config.enabled = enabled
    this.database.configure(this.config)
    if (!enabled) {
      this.runAbort?.abort()
      this.disconnect()
    }
    this.nextScanAt = undefined
    this.changed()
    this.tick()
    return this.snapshot()
  }

  private async drainRealtime(): Promise<void> {
    await this.runWithAbort(async (signal) => {
      await processPendingMatters(this.database, this.agent, this.config, signal, (stage) => {
        this.stage = stage
        this.changed()
      })
    }, '实时事项整理失败')
  }

  private tick(): void {
    if (!this.config.enabled || this.abort.signal.aborted) {
      return
    }
    if (this.config.sources.some((source) => source.kind === 'group' && source.realtime)) {
      this.mentions.ensure(this.config.profile)
    }
    if (!this.running && (!this.nextScanAt || this.nextScanAt <= Date.now())) {
      void this.scan().catch((error) => {
        this.error = String(error)
        this.changed()
      })
    } else if (!this.running && hasReadyMatterMessages(this.database, this.config)) {
      void this.drainRealtime()
    }
  }

  private receiveMention(value: unknown): void {
    if (!this.config.enabled || this.abort.signal.aborted) {
      return
    }
    const raw = dwsRecord(value)
    const source = this.config.sources.find(
      (source) => source.kind === 'group' && source.realtime && source.id === raw.conversation_id
    )
    if (!source || raw.type !== 'user_im_message_receive_at') {
      return
    }
    const message = normalizeMatterMessage(raw, source, this.config.profile)
    if (message.sentAt < this.config.startAt) {
      return
    }
    this.database.ingest([message])
    this.changed()
    if (!this.messageTimer) {
      this.messageTimer = setTimeout(() => {
        this.messageTimer = null
        if (!this.running && this.config.enabled) {
          void this.drainRealtime()
        }
      }, 1500)
      this.messageTimer.unref()
    }
  }

  private disconnect(): void {
    if (this.messageTimer) {
      clearTimeout(this.messageTimer)
    }
    this.messageTimer = null
    this.mentions.stop()
    this.realtimeStatus = '未启用'
  }
}
