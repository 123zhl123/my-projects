import type { Bot } from '../../shared/bot-types'
import type { BotGroup } from '../../shared/bots/bot-group'
import type { BotGroupRuntime } from './bot-group-runtime'

export function defaultBotGroupManager(
  group: Pick<BotGroup, 'members'>,
  bots: readonly Pick<Bot, 'id' | 'name'>[]
): string | undefined {
  return bots.find(
    (bot) =>
      group.members.some((member) => member.botId === bot.id) &&
      bot.name.replace(/\s+/g, '').toLowerCase() === '项目管理员bot'
  )?.id
}

export function ensureDefaultGroupManagers(groups: BotGroupRuntime): void {
  const bots = groups.runtime.bots.list()
  let changed = false
  for (const group of groups.store.list()) {
    if (group.managerBotId !== undefined) {
      continue
    }
    const botId = defaultBotGroupManager(group, bots)
    if (botId) {
      changed = groups.store.setDefaultManager(group.id, botId) || changed
    }
  }
  if (changed) {
    groups.changed()
  }
}
