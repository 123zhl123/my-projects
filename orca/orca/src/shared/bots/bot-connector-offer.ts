// The Connect card a bot asks Orca to put in its chat (`orca bot connectors --offer`). Older clients and
// the phone paint its `text` as a plain line.
import * as z from 'zod'
import type {
  AgentJournalItemBody,
  AgentJournalPlainStatusItem
} from '../agent-session/journal/agent-session-journal-types'
import { CONNECTOR_SOURCE_NAMES } from '../connectors/external-conversation-link'
import { botLinearWorkspaces, botSlackApps, type Bot } from '../bot-types'
import { googleBotAsk, type GoogleBotConnectState } from '../google/google-bot-connect-state'
import {
  orcaCloudNeedsSignIn,
  serverSignInSteps,
  thisHost,
  type OrcaSignInServer
} from './host-orca-sign-in'

export const CONNECTOR_OFFER_SOURCES = ['slack', 'linear', 'github', 'google'] as const
export type ConnectorOfferSource = (typeof CONNECTOR_OFFER_SOURCES)[number]
/** The sources whose card a bot's own links decide; Google's depends on this computer too. */
export type LinkedOfferSource = Exclude<ConnectorOfferSource, 'google'>

export const CONNECTOR_OFFER_NAMES: Record<ConnectorOfferSource, string> = {
  ...CONNECTOR_SOURCE_NAMES,
  google: 'Google'
}

/** What `--offer` takes: the connectors, and webhooks, which are offered only as Sign in. */
export const OFFER_SOURCES = [...CONNECTOR_OFFER_SOURCES, 'webhook'] as const
export type OfferSource = (typeof OFFER_SOURCES)[number]

export const CONNECTOR_OFFER_PRESENTATION = 'connector-offer'

export const ConnectorOfferSchema = z.object({
  botId: z.string().min(1),
  source: z.enum(OFFER_SOURCES),
  /** A workspace or org the owner named that the bot isn't in yet: the card adds it. */
  workspace: z.string().trim().min(1).max(200).optional(),
  /** Already connected: the card adds access (GitHub repositories or organizations, or another
   *  Slack or Linear workspace). */
  addAccess: z.literal(true).optional(),
  /** The host is signed out of Orca: the card is a Sign in line for the source's events. */
  signIn: z.literal(true).optional()
})

export type ConnectorOffer = z.infer<typeof ConnectorOfferSchema>

// What a connected source's add-access card adds: GitHub's install page covers both repositories and orgs.
function addAccessWhat(source: LinkedOfferSource): string {
  return source === 'github'
    ? '更多 GitHub 仓库或组织'
    : `另一个 ${CONNECTOR_OFFER_NAMES[source]} 工作区`
}

// "Slack events", "Webhooks": what a sign-in card is for.
function signInWhat(source: OfferSource): string {
  return source === 'webhook' ? 'Webhooks' : `${CONNECTOR_OFFER_NAMES[source]} 事件`
}

/** The line a client that can't draw the card shows instead; `server` names a headless host. */
export function connectorOfferText(
  offer: ConnectorOffer,
  botName: string,
  server?: OrcaSignInServer
): string {
  if (offer.signIn || offer.source === 'webhook') {
    const steps = serverSignInSteps(server, botName, 'owner')
    return steps
      ? `${signInWhat(offer.source)} 需要在 ${server} 登录 Orca Cloud。${steps} 然后告知 ${botName}。`
      : `${signInWhat(offer.source)} 需要登录 Orca Cloud，请在你的电脑完成登录，然后告知 ${botName}。`
  }
  const name = CONNECTOR_OFFER_NAMES[offer.source]
  if (offer.addAccess && offer.source !== 'google') {
    return `${botName} 请求添加 ${addAccessWhat(offer.source)}。请在你电脑上的工作台 ${botName} 页面，通过 ${name} 添加。`
  }
  const what = offer.workspace ? `${name} (${offer.workspace})` : name
  return `${botName} 请求连接 ${what}。请在你电脑上的工作台 ${botName} 页面，通过“添加连接器”连接。`
}

export function connectorOfferBody(
  offer: ConnectorOffer,
  botName: string,
  server?: OrcaSignInServer
): AgentJournalPlainStatusItem & { connectorOffer: ConnectorOffer } {
  return {
    kind: 'status',
    text: connectorOfferText(offer, botName, server),
    presentation: CONNECTOR_OFFER_PRESENTATION,
    connectorOffer: offer
  }
}

/** The offer on a journal item, or null when it carries none or one this build can't read. */
export function connectorOfferOf(body: AgentJournalItemBody): ConnectorOffer | null {
  if (!('connectorOffer' in body)) {
    return null
  }
  const parsed = ConnectorOfferSchema.safeParse(body.connectorOffer)
  return parsed.success ? parsed.data : null
}

type OfferingBot = Pick<Bot, 'slack' | 'slackApps' | 'linear' | 'linearWorkspaces' | 'github'>

function connected(bot: OfferingBot, source: LinkedOfferSource): boolean {
  return source === 'slack'
    ? botSlackApps(bot).length > 0
    : source === 'linear'
      ? botLinearWorkspaces(bot).length > 0
      : bot.github !== null
}

/** Whether a Linear workspace the owner named is one the bot is in; the others' names live in the cloud. */
function inNamedLinearWorkspace(bot: OfferingBot, workspace: string): boolean {
  const wanted = workspace.toLowerCase()
  return botLinearWorkspaces(bot).some(
    (entry) =>
      entry.workspaceName.toLowerCase() === wanted || entry.urlKey?.toLowerCase() === wanted
  )
}

/**
 * A host signed out of Orca offers Sign in for what reaches the bot through Orca Cloud: webhooks, or a
 * connector it already has (one it lacks gets the Connect card, whose setup asks for sign-in first).
 * Null when the offer isn't a sign-in one.
 */
export function signInOfferReply(
  bot: OfferingBot,
  source: OfferSource,
  /** The host's link to Orca Cloud (ConnectorCloudStatus); undefined without Orca Cloud. */
  status: string | undefined,
  server?: OrcaSignInServer
): { offered: boolean; message: string } | null {
  const signedOut = orcaCloudNeedsSignIn(status)
  if (source === 'google' || (source !== 'webhook' && !(signedOut && connected(bot, source)))) {
    return null
  }
  // Only a known link says signed in: no Orca Cloud at all is no proof of it.
  if (status === undefined) {
    return {
      offered: false,
      message: `${thisHost(server)} 尚未连接 Orca Cloud，无法创建 Webhook，未展示卡片。`
    }
  }
  if (!signedOut) {
    // Signed in; only a link that says ok is worth setting the webhook up again on.
    const why =
      status === 'ok'
        ? '请重新配置 Webhook。'
        : status === 'unreachable'
          ? '目前无法连接 Orca Cloud，恢复后再配置 Webhook。'
          : 'Orca Cloud 当前拒绝连接，请告知用户，不要继续重试。'
    return {
      offered: false,
      message: `${thisHost(server)} 已登录 Orca Cloud，Webhook 无需卡片，未展示卡片。${why}`
    }
  }
  return {
    offered: true,
    message: `用户现在能在此会话看到 ${signInWhat(source).toLowerCase()} 的登录入口，完成后会告知你，届时重新保存。不要指导其点击位置。`
  }
}

/** What `bot connectors --offer` answers. A source the bot has gets the card that adds access (more GitHub
 *  repositories or organizations, or another workspace), except a Linear workspace it is already in. The
 *  bot eval's stand-in answers with it too. */
export function connectorOfferReply(
  bot: OfferingBot,
  source: LinkedOfferSource,
  workspace: string | undefined
): { offered: boolean; message: string; addAccess?: true } {
  const name = CONNECTOR_OFFER_NAMES[source]
  if (source === 'linear' && workspace && inNamedLinearWorkspace(bot, workspace)) {
    return {
      offered: false,
      message: `${name} 已在 ${workspace} 连接，未展示卡片。`
    }
  }
  // A workspace named for Slack or Linear gets its own Add workspace card; GitHub's page picks the org.
  if (connected(bot, source) && (source === 'github' || !workspace)) {
    return {
      offered: true,
      addAccess: true,
      message: `${name} 已连接。用户现在能在此会话看到添加 ${addAccessWhat(source)}${workspace ? ` (${workspace})` : ''} 的卡片，不必重复询问。使用新连接前先用 \`orca bot connectors\` 检查。`
    }
  }
  return {
    offered: true,
    message: `用户现在能在此会话看到 ${name}${workspace ? ` (${workspace})` : ''} 的连接卡片，完成后变为已连接。不要指导点击位置，使用前先用 \`orca bot connectors\` 检查。`
  }
}

/** What `bot connectors --offer google` answers; a card only where the owner can answer it. */
export function googleOfferReply(
  state: GoogleBotConnectState,
  context: { headless: boolean; botName: string }
): { offered: boolean; message: string } {
  const ask = googleBotAsk(state, { ...context, from: 'offer' })
  return { offered: ask.kind === 'card', message: ask.message }
}
