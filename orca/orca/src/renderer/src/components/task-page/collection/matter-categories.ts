import {
  MATTER_CATEGORIES,
  type MatterCategory,
  type MatterCollectionMode
} from '../../../../../shared/work-items/matter-collection-types'

export type MatterCategoryFilter = 'all' | MatterCategory | 'uncategorized'

export type MatterCategoryMeta = {
  value: MatterCategory
  label: string
  description: string
  badgeClassName: string
  activeChipClassName: string
}

export const MATTER_CATEGORY_META: Record<MatterCategory, MatterCategoryMeta> = {
  feature: {
    value: 'feature',
    label: '需求开发',
    description: '功能需求、架构与接口设计、研发排期',
    badgeClassName: 'bg-blue-500/12 text-blue-700 dark:bg-blue-400/15 dark:text-blue-300',
    activeChipClassName:
      'bg-blue-500/15 text-blue-700 ring-1 ring-inset ring-blue-500/25 dark:bg-blue-400/20 dark:text-blue-200 dark:ring-blue-400/30'
  },
  bugfix: {
    value: 'bugfix',
    label: '问题修复',
    description: '线上/预发故障、报错排查、缺陷修复',
    badgeClassName: 'bg-rose-500/12 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300',
    activeChipClassName:
      'bg-rose-500/15 text-rose-700 ring-1 ring-inset ring-rose-500/25 dark:bg-rose-400/20 dark:text-rose-200 dark:ring-rose-400/30'
  },
  followup: {
    value: 'followup',
    label: '待办跟进',
    description: '审批、确认、回复、协调、活动或进度跟进',
    badgeClassName: 'bg-amber-500/15 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300',
    activeChipClassName:
      'bg-amber-500/18 text-amber-800 ring-1 ring-inset ring-amber-500/30 dark:bg-amber-400/20 dark:text-amber-200 dark:ring-amber-400/30'
  },
  tech_share: {
    value: 'tech_share',
    label: '技术分享',
    description: '技术文章、架构经验、研发规范与排错案例',
    badgeClassName: 'bg-violet-500/12 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300',
    activeChipClassName:
      'bg-violet-500/15 text-violet-700 ring-1 ring-inset ring-violet-500/25 dark:bg-violet-400/20 dark:text-violet-200 dark:ring-violet-400/30'
  },
  memo: {
    value: 'memo',
    label: '信息备忘',
    description: '重要通知、决策结论、关键链接与规则备忘',
    badgeClassName: 'bg-teal-500/12 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300',
    activeChipClassName:
      'bg-teal-500/15 text-teal-700 ring-1 ring-inset ring-teal-500/25 dark:bg-teal-400/20 dark:text-teal-200 dark:ring-teal-400/30'
  }
}

export const MATTER_CATEGORY_LIST: readonly MatterCategoryMeta[] = MATTER_CATEGORIES.map(
  (category) => MATTER_CATEGORY_META[category]
)

export function getMatterCategoryMeta(
  category: MatterCategory | undefined
): MatterCategoryMeta | null {
  return category ? (MATTER_CATEGORY_META[category] ?? null) : null
}

export function getMatterCategoryLabel(category: MatterCategory | undefined): string {
  return getMatterCategoryMeta(category)?.label ?? '未分类'
}

export const MATTER_COLLECTION_MODE_OPTIONS: readonly {
  value: MatterCollectionMode
  label: string
  description: string
}[] = [
  {
    value: 'all_useful',
    label: '全部有用信息',
    description: '收集工作待办、技术分享、重要通知与备忘'
  },
  {
    value: 'personal_only',
    label: '仅与我相关',
    description: '仅收集明确交给本人或提醒本人的内容'
  }
]
