import { defineFixture } from '../../../component-fixtures/component-fixture'
import { setRendererUiLanguage } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import type {
  CollectedMatter,
  MatterCollectionSnapshot
} from '../../../../../shared/work-items/matter-collection-types'
import TaskPage from '../TaskPage'
import { MatterSourcesPanel } from './MatterSourcesPanel'

const now = Date.now()
const minute = 60_000
const hour = 60 * minute

const sampleItems: CollectedMatter[] = [
  {
    id: 'matter-1',
    title: '评估官方定时任务单独建表及前端传 uuid 设计',
    category: 'feature',
    status: 'pending',
    revision: 2,
    createdAt: now - 12 * minute,
    updatedAt: now - 12 * minute,
    linkedSessions: [
      {
        id: 'link-1',
        targetKind: 'bot',
        hostId: 'local',
        targetId: 'bot-1',
        targetName: '架构助手',
        sessionId: 'session-1',
        sessionTitle: '评估官方定时任务单独建表及前端传 uuid 设计',
        model: 'GPT-5.3 Codex',
        reasoningEffort: 'High',
        createdAt: now - 5 * minute
      }
    ],
    content: [
      '**事项背景**：当前官方定时任务使用独立表 `cop_scheduled_official_task`，并与旧表 `cop_kis_knowledge_evolution_task` 分离；同时注册接口存在前端传入 `uuid` 的逻辑。',
      '**核心争议点**：1）是否应直接在 `cop_kis_knowledge_evolution_task` 加字段而非单独建表（独立建表主要考虑 team/user token、通知配置及后续扩展）；2）注册阶段由前端传 `uuid` 的设计合理性尚未收敛。',
      '**需要跟进**：整理两张表的字段与扩展差异说明，以及注册传 `uuid` 的原因，确认是否需要调整表结构或注册逻辑。'
    ].join('\n\n'),
    sources: [
      {
        key: 'src-1',
        conversationId: 'conv-aiya',
        conversationName: '艾雅',
        messageId: 'msg-1',
        senderName: '艾雅',
        sentAt: now - 30 * minute,
        excerpt:
          '有一个小小的疑问，cop_scheduled_official_task表单独做个壳子的话，哪为啥不直接在cop_kis_knowledge_evolution_task增加个字段',
        url: 'https://dingtalk.example.com/msg/1'
      },
      {
        key: 'src-2',
        conversationId: 'conv-aiya',
        conversationName: '艾雅',
        messageId: 'msg-2',
        senderName: '初离',
        sentAt: now - 28 * minute,
        excerpt:
          '两者还是不太一样，官方任务除了字段之外还有 team token、user token 以及是否能通知这类配置，而且旧表里任务太多，当时想着以后万一扩展就直接摘出来单独建表了。\n引用消息：{"openMessageId":"msg-1","senderName":"艾雅","content":"有一个小小的疑问，cop_scheduled_official_task表单独做个壳子的话，哪为啥不直接在cop_kis_knowledge_evolution_task增加个字段"}'
      },
      {
        key: 'src-3',
        conversationId: 'conv-aiya',
        conversationName: '艾雅',
        messageId: 'msg-3',
        senderName: '艾雅',
        sentAt: now - 25 * minute,
        excerpt:
          '[图片消息](mediaId=@sampleMedia1)还有一个问题，为什么注册接口要让前端传入一个 uuid？\n注意：如需下载使用dws chat message download-media命令下载'
      },
      {
        key: 'src-4',
        conversationId: 'conv-aiya',
        conversationName: '艾雅',
        messageId: 'msg-4',
        senderName: '艾雅',
        sentAt: now - 24 * minute,
        excerpt:
          '[文件] 表结构对比方案.pdf fileId: sampleFilePdf1 注意：如需下载使用dws drive download命令下载\n刚才也整理了一份 PDF 发你了。'
      },
      {
        key: 'src-5',
        conversationId: 'conv-aiya',
        conversationName: '艾雅',
        messageId: 'msg-5',
        senderName: '初离',
        sentAt: now - 22 * minute,
        excerpt:
          '[文件] dws-ant.zip fileId: sampleFileZip1 注意：如需下载使用dws drive download命令下载'
      },
      {
        key: 'src-6',
        conversationId: 'conv-aiya',
        conversationName: '艾雅',
        messageId: 'msg-6',
        senderName: '艾雅',
        sentAt: now - 20 * minute,
        excerpt: '好的，uuid 那块方便的话也顺便说下背景哈。'
      }
    ]
  },
  {
    id: 'matter-2',
    title: '补充三个系统到代码架构分析',
    category: 'followup',
    status: 'pending',
    revision: 1,
    createdAt: now - 2 * hour,
    updatedAt: now - 2 * hour,
    content: [
      '将 `embenefit`、`hrcomuser`、`hrhomekernel` 三个系统补充到 `app-knowledge-zata` 仓库的代码架构分析中。',
      '**需要跟进**：确认三个仓库权限后触发增量分析，完成后同步结果链接。'
    ].join('\n\n'),
    sources: [
      {
        key: 'src-2-1',
        conversationId: 'conv-ps',
        conversationName: '知识工程研发群',
        messageId: 'msg-2-1',
        senderName: '蓬山',
        sentAt: now - 2 * hour,
        excerpt:
          '麻烦把 embenefit、hrcomuser、hrhomekernel 三个系统也补到架构分析里，今天尽量先出一版结果。'
      }
    ]
  },
  {
    id: 'matter-3',
    title: '排查周日停调后 CPU 仍被打爆问题',
    category: 'bugfix',
    status: 'pending',
    revision: 1,
    createdAt: now - 3 * hour,
    updatedAt: now - 3 * hour,
    content: [
      '**问题现象**：11.29 周日凌晨 2:00 后定时任务已停止调度，但容器 CPU 使用率仍持续飙升至 98%。',
      '**待排查**：确认上次修复是否已推送，并登录服务器查看对应时间段日志和请求类型分布。'
    ].join('\n\n'),
    sources: [
      {
        key: 'src-3-1',
        conversationId: 'conv-zn',
        conversationName: '琢楠',
        messageId: 'msg-3-1',
        senderName: '琢楠',
        sentAt: now - 3 * hour,
        excerpt: '看一下 11.29 周日凌晨的监控，定时任务不是停了吗怎么 CPU 又打爆了？'
      }
    ]
  },
  {
    id: 'matter-4',
    title: '整改 cop_scheduled_task 建表规范',
    category: 'tech_share',
    status: 'confirmed',
    revision: 1,
    createdAt: now - 28 * hour,
    updatedAt: now - 26 * hour,
    content: '处理并整改 cop_scheduled_task 建表不规范问题，后续按 ODC / 数据库建表规范执行。',
    sources: [
      {
        key: 'src-4-1',
        conversationId: 'conv-dba',
        conversationName: 'DBA 评审群',
        messageId: 'msg-4-1',
        senderName: '云舒',
        sentAt: now - 28 * hour,
        excerpt: '建表字段注释和审计时间字段需要按规范补齐。'
      }
    ]
  }
]

const sampleSnapshot: MatterCollectionSnapshot = {
  config: {
    profile: 'ding123456:446055',
    identity: '周洪立，花名初离。只收集明确与我有关的工作和提醒。',
    agentId: 'antigravity',
    model: 'gemini-4-hydrogen-high',
    enabled: true,
    intervalMinutes: 30,
    startAt: now - 24 * hour,
    sources: [
      {
        id: 'conv-aiya',
        name: '艾雅',
        kind: 'direct',
        scheduled: true,
        realtime: false,
        lastSuccessAt: now - 12 * minute
      },
      {
        id: 'conv-ps',
        name: '知识工程研发群',
        kind: 'group',
        scheduled: true,
        realtime: true,
        lastSuccessAt: now - 12 * minute
      },
      {
        id: 'conv-zn',
        name: '琢楠',
        kind: 'direct',
        scheduled: true,
        realtime: false,
        lastSuccessAt: now - 12 * minute
      }
    ]
  },
  items: sampleItems,
  running: false,
  stage: '',
  realtimeStatus: '监听中',
  error: '',
  pendingMessages: 0,
  lastScanAt: now - 12 * minute,
  nextScanAt: now + 18 * minute
}

function setupFixture(snapshot: MatterCollectionSnapshot): void {
  useAppStore.setState((state) =>
    state.settings ? { settings: { ...state.settings, uiLanguage: 'zh' } } : {}
  )
  setRendererUiLanguage('zh')
  Reflect.set(window.api, 'matterCollection', {
    account: async () => ({ profile: snapshot.config.profile, identity: snapshot.config.identity }),
    snapshot: async () => snapshot,
    configure: async (config: MatterCollectionSnapshot['config']) => ({ ...snapshot, config }),
    searchSources: async () => [],
    scan: async () => undefined,
    setEnabled: async (enabled: boolean) => ({
      ...snapshot,
      config: { ...snapshot.config, enabled }
    }),
    update: async () => snapshot.items[0],
    reorganize: async () => snapshot.items[0],
    suggestEdit: async () => ({
      title: snapshot.items[0]?.title,
      content: snapshot.items[0]?.content ?? '',
      reply: '已按要求调整。',
      revision: 2
    }),
    loadMedia: async () => ({
      dataUrl:
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      mimeType: 'image/png'
    }),
    getCachedFile: async (input: { resourceId: string; fileName?: string }) =>
      input.resourceId === 'sampleFilePdf1'
        ? {
            localPath: '/tmp/sample/表结构对比方案.pdf',
            fileName: input.fileName || '表结构对比方案.pdf',
            sizeBytes: 428_512,
            extension: 'pdf'
          }
        : null,
    downloadFile: async (input: { fileName?: string }) => ({
      localPath: `/tmp/sample/${input.fileName || 'dws-ant.zip'}`,
      fileName: input.fileName || 'dws-ant.zip',
      sizeBytes: 1_339_062,
      extension: (input.fileName || 'dws-ant.zip').split('.').pop() || ''
    }),
    openFile: async (input: { fileName?: string }) => ({
      status: 'opened' as const,
      localPath: `/tmp/sample/${input.fileName || 'attachment'}`
    }),
    revealFile: async (input: { fileName?: string }) => ({
      localPath: `/tmp/sample/${input.fileName || 'attachment'}`
    }),
    saveFileAs: async (input: { fileName?: string }) => ({
      canceled: false as const,
      destinationPath: `/tmp/Downloads/${input.fileName || 'attachment'}`
    }),
    onChanged: () => () => undefined
  })
}

export const inbox = defineFixture({
  width: 1180,
  setup: () => setupFixture(sampleSnapshot),
  render: () => (
    <div className="flex h-[980px] flex-col bg-background text-foreground">
      <TaskPage />
    </div>
  )
})

export const sourcesDrawer = defineFixture({
  width: 1180,
  setup: () => setupFixture(sampleSnapshot),
  render: () => (
    <div className="relative flex h-[760px] flex-col bg-background text-foreground">
      <TaskPage />
      <MatterSourcesPanel
        open
        config={sampleSnapshot.config}
        onClose={() => undefined}
        onSaved={() => undefined}
      />
    </div>
  )
})

export const onboarding = defineFixture({
  width: 1180,
  setup: () =>
    setupFixture({
      ...sampleSnapshot,
      config: { ...sampleSnapshot.config, enabled: false, sources: [] },
      items: [],
      realtimeStatus: '未启用',
      lastScanAt: undefined,
      nextScanAt: undefined
    }),
  render: () => (
    <div className="flex h-[680px] flex-col bg-background text-foreground">
      <TaskPage />
    </div>
  )
})
