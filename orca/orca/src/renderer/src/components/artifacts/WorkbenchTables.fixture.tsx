import { defineFixture } from '../../component-fixtures/component-fixture'
import { useAppStore } from '@/store'
import { setRendererUiLanguage } from '@/i18n/i18n'
import { ArtifactCollection } from './ArtifactCollection'
import { SkillsList } from '../skills/catalog/SkillsList'
import { InternalTaskPage } from '../task-page/internal/InternalTaskPage'
import type { ArtifactListItem } from '../../../../shared/artifacts/artifacts'
import type { DiscoveredSkill } from '../../../../shared/skills/discovery/skills'

const setup = (): void => {
  useAppStore.setState((state) =>
    state.settings ? { settings: { ...state.settings, uiLanguage: 'zh' } } : {}
  )
  setRendererUiLanguage('zh')
}
const noop = (): void => {}
const artifacts: ArtifactListItem[] = ['需求调研报告', '定时任务执行记录', '界面验收说明'].map(
  (title, index) => ({
    artifact: {
      version: 1,
      slug: `artifact-${index}`,
      title,
      originalFileName: `${title}.md`,
      sourceContentType: 'text/markdown',
      renderedContentType: 'text/html',
      createdAt: '2026-11-28T07:00:00Z',
      updatedAt: '2026-11-28T07:00:00Z',
      expiresAt: '2026-12-28T07:00:00Z',
      byteSize: 2048 + index * 1024,
      deletedAt: null
    },
    shareUrl: `https://example.com/artifact-${index}`
  })
)
const skills: DiscoveredSkill[] = ['orca-cli', 'orchestration', 'yuque'].map((name) => ({
  id: name,
  name,
  description: `使用 ${name} 完成任务，复用已授权的工作区与工具。`,
  providers: ['codex', 'claude'],
  sourceKind: 'home',
  sourceLabel: '本机',
  rootPath: '/fixture/skills',
  directoryPath: `/fixture/skills/${name}`,
  skillFilePath: `/fixture/skills/${name}/SKILL.md`,
  installed: true,
  updatedAt: 1795850000000
}))

export const artifactTable = defineFixture({
  width: 1000,
  setup,
  render: () => (
    <div className="flex h-[420px] flex-col bg-background pt-4 text-foreground">
      <ArtifactCollection
        artifacts={artifacts}
        deletingId={null}
        selectedSlug="artifact-1"
        selectArtifact={noop}
        deleteArtifact={noop}
        hasMore={false}
        loadingMore={false}
        loadMore={noop}
        onRefresh={noop}
        isRefreshing={false}
      />
    </div>
  )
})
export const skillsTable = defineFixture({
  width: 1000,
  setup,
  render: () => (
    <div className="bg-background p-5 text-foreground">
      <SkillsList
        skills={skills}
        allSkills={skills}
        local
        ownerHostId="local"
        agentByRootPath={new Map()}
        selectedIds={new Set()}
        selectionMode={null}
        deleteSupported
        deleteUnsupportedReason={null}
        onSelectedChange={noop}
        onSelectResults={noop}
        onShare={noop}
        onDelete={noop}
      />
    </div>
  )
})
export const taskTable = defineFixture({
  width: 1000,
  setup: () => {
    setup()
    Reflect.set(window.api, 'internalTasks', {
      list: async () => ({
        items: ['验证定时任务恢复', '统一导航与表格样式', '检查知识库读取权限'].map(
          (title, index) => ({
            provider: 'dima',
            id: String(index),
            identifier: `R00${index + 1}`,
            number: index + 1,
            type: 'issue',
            title,
            url: 'https://example.com/task',
            description: '任务详情',
            status: index === 0 ? 'closed' : 'opened',
            updatedAt: '2026-11-28T07:00:00Z',
            assignees: ['项目管理员'],
            creator: '446055',
            project: '知识工程 - EvoBase'
          })
        ),
        hasMore: false,
        errors: [],
        projects: [],
        account: '446055'
      }),
      detail: async (task: unknown) => task
    })
  },
  render: () => (
    <div className="flex h-[520px] flex-col bg-background pt-4 text-foreground">
      <InternalTaskPage provider="dima" />
    </div>
  )
})
