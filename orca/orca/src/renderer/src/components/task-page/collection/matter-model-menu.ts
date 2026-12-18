import type { NewTabAgentMenuModel } from '@/components/agent/launch-menu/new-tab-agent-menu-model'
import type { BotAgent } from '../../../../../shared/bot-types'

export function matterModelMenu(
  menu: NewTabAgentMenuModel,
  agent: BotAgent | undefined
): NewTabAgentMenuModel {
  return menu.state === 'settled'
    ? { ...menu, rows: menu.rows.filter((row) => row.agent === agent) }
    : menu
}
