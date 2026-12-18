// `orca bot connectors`: per service, the tool a bot uses, who it acts as, whether it is signed in on
// this computer, and whether Orca Cloud wakes it there; with the workspaces it is in, as refs.
import { botLinearWorkspaces, botSlackApps, type Bot } from '../bot-types'
import { CONNECTOR_OFFER_NAMES, type ConnectorOfferSource } from './bot-connector-offer'
import type { GoogleAccountView, GoogleServiceReadiness } from '../google/google-connect-types'
import { GOOGLE_SERVICE_INFO } from '../google/google-scopes'
import { botGoogleConnectState, type GoogleHostConnect } from '../google/google-bot-connect-state'
import {
  botGoogleAccess,
  botGoogleDefault,
  googleEmailKey,
  type GoogleDefaultRead
} from '../google/google-bot-accounts'

export type BotConnectorService = {
  source: ConnectorOfferSource
  tool: string
  /** Who what the tool does shows as: the bot's owner, or the bot itself. */
  actsAs: 'owner' | 'bot'
  signedIn: boolean
  /** The one line to tell the owner when it isn't signed in. */
  gap?: string
  /** Connected to Orca Cloud, which wakes the bot there. */
  wakes: boolean
  /** A link the owner opens to approve what the bot's app newly needs. */
  approveUrl?: string
  /** Which accounts and services work, when that is more than signed in or not. */
  detail?: string
}

type RefView = { ref: string; label: string }
export type BotConnectorWorkspace = RefView & { source: string; places?: RefView[] }

export type BotConnectorsView = {
  bot: string
  services: BotConnectorService[]
  workspaces: BotConnectorWorkspace[]
  /** Why the workspaces couldn't be listed, when they couldn't. */
  workspacesNote?: string
}

export const GH_SIGNED_OUT = '请在本机运行 `gh auth login`。'
export const GH_MISSING = '请在本机安装 GitHub CLI（gh），然后运行 `gh auth login`。'
export const LINEAR_NO_KEY = '请为 Bot 连接 Linear，或在“设置 › 集成”中添加 Linear API 密钥。'

// linear: a Linear API key or a Connect Linear login on this computer.
// google: the Google accounts connected on this computer; absent from hosts that report none.
// googleApp: whether this computer has a Google app (client) to sign in with.
// googleDefault: this computer's default as the host reads it: an account, none, or unreadable.
export type LocalSignIns = {
  gh: 'signed-in' | 'signed-out' | 'missing'
  linear: boolean
  google?: readonly GoogleAccountView[]
  googleApp?: boolean
  googleDefault?: GoogleDefaultRead
}

const OFFER_GOOGLE = '`orca bot connectors --offer google`'
const GOOGLE_HOST_GAPS: Record<Exclude<GoogleHostConnect, 'connected'>, string> = {
  'no-app': `本机尚未配置 Google；使用 ${OFFER_GOOGLE} 请求用户配置。`,
  'signed-out': `本机尚未登录 Google；使用 ${OFFER_GOOGLE} 请求用户登录。`,
  reconnect: `Google 授权已失效；使用 ${OFFER_GOOGLE} 请求用户重新连接。`
}

const GOOGLE_STATES: Record<GoogleServiceReadiness['state'], string> = {
  ready: '就绪',
  'needs-permission': '未授权',
  'api-disabled': 'API 未开启',
  'blocked-by-admin': '被管理员阻止',
  error: '不可用'
}

/** Google's row: the owner's accounts on this computer, if the owner turned Google on for this bot. */
function googleService(
  bot: Pick<Bot, 'google' | 'googleAccounts'>,
  hostAccounts: readonly GoogleAccountView[],
  app: boolean,
  computerDefault: GoogleDefaultRead
): BotConnectorService {
  // Only the accounts the bot may use, and the default its calls without --account go to: the
  // host's rule, so an unreadable default marks none.
  const { allowed, host, accounts } = botGoogleConnectState(bot, {
    client: app,
    accounts: hostAccounts
  })
  const read = botGoogleDefault(botGoogleAccess(bot), computerDefault)
  const defaultAccount = 'email' in read ? read.email : null
  const isDefault = (account: GoogleAccountView): boolean =>
    defaultAccount !== null && googleEmailKey(account.email) === defaultAccount
  const connected = accounts.filter((account) => account.status === 'connected')
  const gap = !allowed
    ? `运行 ${OFFER_GOOGLE} 向用户提出请求。`
    : host === 'connected'
      ? undefined
      : accounts.length === 0 && hostAccounts.length > 0
        ? `本机的 Google 账号均未分配给你；使用 ${OFFER_GOOGLE} 请求用户选择。`
        : GOOGLE_HOST_GAPS[host]
  // A signed-out default stays listed: calls without --account still go to it, and fail.
  const signedOutDefault = accounts.find(
    (account) => isDefault(account) && account.status !== 'connected'
  )
  const detail = [
    ...(signedOutDefault ? [`${signedOutDefault.email}（默认）：已退出，需要重新连接`] : []),
    ...connected.map(
      (account) =>
        `${account.email}${isDefault(account) ? '（默认）' : ''}: ${account.services
          .map(
            (service) =>
              `${GOOGLE_SERVICE_INFO[service.service].label} ${GOOGLE_STATES[service.state]}`
          )
          .join(', ')}`
    )
  ].join('; ')
  return {
    source: 'google',
    tool: 'orca gmail|calendar|contacts',
    actsAs: 'owner',
    signedIn: gap === undefined,
    ...(gap ? { gap } : {}),
    wakes: false,
    ...(detail ? { detail } : {})
  }
}

const SLACK_NO_APP = '运行 `orca bot connectors --offer slack`，向用户展示连接卡片。'
const SLACK_NOT_INSTALLED =
  'Slack 应用尚未安装，请用户到工作台的 Bot 页面，在 Slack 区域完成配置或移除它。'

/** What Orca Cloud says a bot can act through; Slack is listed once its app is installed. */
export type CloudSource = { source: string; approveUrl?: string }

/**
 * Each service's row, from the bot's links and what this computer is signed in to. `cloud`: Orca
 * Cloud's sources, when it answered; without them, the Slack app this computer set up stands.
 */
export function botConnectorServices(
  bot: Pick<
    Bot,
    'slack' | 'slackApps' | 'linear' | 'linearWorkspaces' | 'github' | 'google' | 'googleAccounts'
  >,
  local: LocalSignIns,
  cloud?: readonly CloudSource[]
): BotConnectorService[] {
  const hasApp = botSlackApps(bot).length > 0
  const cloudSlack = cloud?.find((entry) => entry.source === 'slack')
  // A created app whose install Slack refused or nobody finished is not connected.
  const slack = cloud ? cloudSlack !== undefined : hasApp
  return [
    {
      source: 'github',
      tool: 'gh',
      actsAs: 'owner',
      signedIn: local.gh === 'signed-in',
      ...(local.gh === 'signed-in'
        ? {}
        : { gap: local.gh === 'missing' ? GH_MISSING : GH_SIGNED_OUT }),
      wakes: bot.github !== null
    },
    {
      source: 'linear',
      tool: 'orca linear',
      actsAs: 'owner',
      signedIn: local.linear,
      ...(local.linear ? {} : { gap: LINEAR_NO_KEY }),
      wakes: botLinearWorkspaces(bot).length > 0
    },
    {
      source: 'slack',
      tool: 'orca slack',
      actsAs: 'bot',
      signedIn: slack,
      ...(slack ? {} : { gap: hasApp ? SLACK_NOT_INSTALLED : SLACK_NO_APP }),
      wakes: slack,
      ...(cloudSlack?.approveUrl ? { approveUrl: cloudSlack.approveUrl } : {})
    },
    ...(local.google
      ? [
          googleService(
            bot,
            local.google,
            local.googleApp === true,
            local.googleDefault ?? { email: null }
          )
        ]
      : [])
  ]
}

function serviceLines(service: BotConnectorService, botName: string): string[] {
  const name = CONNECTOR_OFFER_NAMES[service.source]
  const as = service.actsAs === 'owner' ? '代表用户' : `以 ${botName} 身份`
  const state = service.signedIn
    ? service.actsAs === 'bot'
      ? '已连接。'
      : '已登录。'
    : `${service.actsAs === 'bot' ? '未连接。' : '未登录。'} ${service.gap ?? ''}`.trim()
  const wakes =
    service.source === 'slack' || service.source === 'google'
      ? null
      : service.wakes
        ? `  已连接：工作台会在此处通过 @提及和已订阅事件唤醒 ${botName}。`
        : `  尚未连接唤醒功能：运行 \`orca bot connectors --offer ${service.source}\`，以接收 @提及或订阅事件。`
  return [
    `${name}: \`${service.tool}\`, ${as}. ${state}`,
    ...(service.detail ? [`  ${service.detail}`] : []),
    ...(wakes ? [wakes] : []),
    ...(service.approveUrl ? [`  请用户授权：${service.approveUrl}`] : [])
  ]
}

export function formatBotConnectors(view: BotConnectorsView): string {
  const places = view.workspaces.flatMap((workspace) => [
    `${workspace.ref}  ${workspace.source}: ${workspace.label}`,
    ...(workspace.places ?? []).map((place) => `  ${place.ref}  ${place.label}`)
  ])
  return [
    ...view.services.flatMap((service) => serviceLines(service, view.bot)),
    '',
    `${view.bot} 所在位置（引用可用于自动化）：`,
    ...(places.length > 0 ? places : [view.workspacesNote ?? '尚未加入任何位置。'])
  ].join('\n')
}
