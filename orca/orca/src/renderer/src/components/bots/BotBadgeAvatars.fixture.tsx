import { defineFixture } from '../../component-fixtures/component-fixture'
import type { Bot } from '../../../../shared/bot-types'
import { BotAvatar } from './BotAvatar'
import { botAvatarAccentStyle } from '../session-hub/SessionHubRowVisuals'

const BASE_BOT: Bot = {
  id: 'preview',
  hostId: 'local',
  name: 'Bot',
  folder: 'preview',
  folderWorkspaceId: 'preview-home',
  chatSessionId: 'preview-chat',
  agent: 'antigravity',
  avatar: null,
  paused: false,
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  github: null,
  linear: null,
  createdAt: 1,
  updatedAt: 1
}

const FOUR_BOTS: readonly { bot: Bot; role: string; oldAvatar: string }[] = [
  {
    bot: { ...BASE_BOT, id: 'orca-dev', name: 'orca研发 Bot', avatar: 'badge:orca-dev' },
    role: 'Orca 配置与客户端/CLI 源码研发',
    oldAvatar: 'mascot:B1'
  },
  {
    bot: { ...BASE_BOT, id: 'delivery', name: '交付流程 Bot', avatar: 'badge:delivery' },
    role: '部署 / 镜像 / PR 审批 / 迭代 / Dima',
    oldAvatar: 'mascot:D1'
  },
  {
    bot: { ...BASE_BOT, id: 'qa-test', name: 'EvoBase测试 Bot', avatar: 'badge:qa-test' },
    role: 'EvoBase GUI 黑盒测试与回归验收',
    oldAvatar: 'mascot:M1'
  },
  {
    bot: { ...BASE_BOT, id: 'dev-lead', name: '研发主控 Bot', avatar: 'badge:dev-lead' },
    role: '全部业务仓库研发主控调度',
    oldAvatar: 'mascot:H2'
  }
]

export const gallery = defineFixture({
  width: 780,
  render: () => (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5 text-foreground">
      <div className="text-sm font-semibold">4 Bot 新头像与配色方案预览（旧 vs 新 · 多尺寸）</div>
      <div className="grid grid-cols-1 gap-2.5">
        {FOUR_BOTS.map(({ bot, role, oldAvatar }) => {
          const style = botAvatarAccentStyle(bot)
          return (
            <div
              key={bot.id}
              className="flex items-center justify-between gap-4 rounded-lg border border-border/70 bg-muted/20 px-3.5 py-2.5"
            >
              <div className="flex min-w-0 items-center gap-3">
                <BotAvatar bot={bot} className="size-12 rounded-xl" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span style={style} className="bot-avatar-accent-text text-sm font-semibold">
                      {bot.name}
                    </span>
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-3xs text-muted-foreground">
                      {bot.avatar}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-xs text-muted-foreground">{role}</div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <BotAvatar bot={bot} className="size-4 rounded" />
                  <BotAvatar bot={bot} className="size-6 rounded-md" />
                  <BotAvatar bot={bot} className="size-8 rounded-lg" />
                </div>
                <span className="text-3xs text-muted-foreground">旧:</span>
                <BotAvatar bot={{ ...bot, avatar: oldAvatar }} className="size-6 rounded-md" />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
})
