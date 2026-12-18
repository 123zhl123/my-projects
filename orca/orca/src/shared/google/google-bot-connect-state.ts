// Whether a bot may use Google and where this host's Google sign-in stands, as separate facts; each
// caller (offer, a bot's setup start, `bot connectors`, Add connector) picks its own step from them.
import type { Bot } from '../bot-types'
import type { GoogleAccountView } from './google-connect-types'
import { botGoogleAccess, botMayUseGoogleAccount } from './google-bot-accounts'
import { googleSetupRunActive, type GoogleSetupRun } from './google-setup-run'

export type GoogleHostConnect = 'no-app' | 'signed-out' | 'reconnect' | 'connected'

export type GoogleBotConnectState = {
  /** The owner turned Google on for this bot. */
  allowed: boolean
  host: GoogleHostConnect
}

export function googleBotConnectState(input: {
  allowed: boolean
  client: unknown
  accounts: readonly Pick<GoogleAccountView, 'status'>[]
}): GoogleBotConnectState {
  const { allowed, client, accounts } = input
  const host: GoogleHostConnect = accounts.some((account) => account.status === 'connected')
    ? 'connected'
    : accounts.length > 0
      ? 'reconnect'
      : client
        ? 'signed-out'
        : 'no-app'
  return { allowed, host }
}

/** One bot's Google, as `orca bot connectors` and its Google row read it: only the host accounts it may use. */
export function botGoogleConnectState<A extends Pick<GoogleAccountView, 'email' | 'status'>>(
  bot: Pick<Bot, 'google' | 'googleAccounts'>,
  host: { client: unknown; accounts: readonly A[] }
): GoogleBotConnectState & { accounts: A[] } {
  const access = botGoogleAccess(bot)
  const accounts = host.accounts.filter((account) => botMayUseGoogleAccount(access, account.email))
  return {
    ...googleBotConnectState({ allowed: bot.google === true, client: host.client, accounts }),
    accounts
  }
}

/** Setting up, on the bot's Google row: a setup runs and the bot can't use Google yet. A run left
 *  open after Google started working some other way doesn't count. */
export function botGoogleSettingUp(
  state: GoogleBotConnectState,
  run: Pick<GoogleSetupRun, 'state'> | null | undefined
): boolean {
  return googleSetupRunActive(run) && !(state.allowed && state.host === 'connected')
}

/** What a bot's ask for Google comes to: nothing to do, a Connect card, or (where no owner window can
 *  answer a card) a line saying what to do. A bot's setup start with no app here runs the setup instead. */
export type GoogleBotAsk = {
  kind: 'on' | 'card' | 'server'
  message: string
}

export function googleBotAsk(
  state: GoogleBotConnectState,
  context: { from: 'offer' | 'start'; headless: boolean; botName: string }
): GoogleBotAsk {
  const { from, headless, botName } = context
  if (state.allowed && state.host === 'connected') {
    // An offer while on is the owner wanting another account: the Connected card adds one.
    return from === 'offer' && !headless
      ? {
          kind: 'card',
          message:
            '你已启用 Google。用户现在能在此会话看到 Google 已连接卡片，可添加其他账号。`orca bot connectors` 列出各账号及默认账号，使用其他账号时加 --account。'
        }
      : {
          kind: 'on',
          message: headless
            ? '你已启用 Google 且已登录，未展示卡片。用户可在此服务器终端用 `orca google connect` 添加其他账号，`orca bot connectors` 列出各账号及默认账号。'
            : '你已启用 Google 且已登录，未展示卡片。`orca bot connectors` 可列出各服务。'
        }
  }
  if (headless) {
    return { kind: 'server', message: serverLine(state, botName) }
  }
  return {
    kind: 'card',
    message:
      from === 'start'
        ? '本机已有 Google 应用，无需新建。用户现在能在此会话看到 Google 连接卡片，请结束回合，回答后会通知你。'
        : '用户现在能在此会话看到 Google 连接卡片，完成后变为已连接，不要指导点击位置。'
  }
}

function serverLine(state: GoogleBotConnectState, botName: string): string {
  switch (state.host) {
    case 'connected':
      return `未展示卡片。用户可在此服务器终端用 \`orca google bot ${botName} --on\` 为你启用 Google。`
    case 'signed-out':
    case 'reconnect':
      return '未展示卡片。服务器已配置 Google 应用，但账号需要在这里登录或重连，仅为你启用 Google 不能解决。'
    case 'no-app':
      return '未展示卡片。服务器未配置 Google 应用，请用 `orca bot google-setup start` 开始配置。'
  }
}
