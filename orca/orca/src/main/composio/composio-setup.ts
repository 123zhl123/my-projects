// Composio setup in a bot's chat. The owner starts it from Add connector; the bot explains and asks
// Orca for the card it needs; the owner's clicks reach the bot as hidden card answers, never bubbles.
import {
  composioUserOfBot,
  type ComposioAppSignIn,
  type ComposioConnection
} from '../../shared/composio/composio-apps'
import type {
  ComposioSetupApp,
  ComposioSetupCardRef
} from '../../shared/composio/composio-setup-card'
import type { COMPOSIO_SETUP_STARTED_FROM } from '../../shared/rpc-contract/bots-composio-params'
import type { ComposioBots } from './composio-bots'

export type ComposioSetupStartedFrom = (typeof COMPOSIO_SETUP_STARTED_FROM)[number]

const FROM_LABEL: Record<ComposioSetupStartedFrom, string> = {
  'add-connector': '添加连接器',
  tools: 'Tools'
}

export type ComposioSetupChat = {
  botName: (botId: string) => string
  /** Tells the bot, with nothing drawn in the chat; returns the chat it went to. */
  tellBot: (botId: string, line: string) => Promise<{ sessionId: string }>
  /** The bot's chat, if it has one. */
  chatOf: (botId: string) => string | undefined
  /** An Orca status line, or a setup card, in a chat. */
  write: (sessionId: string | undefined, item: ComposioSetupCardRef | string) => void
}

/** What the bot hears about the app's Connect card, from how the app signs in. */
function connectNote(app: ComposioSetupApp, signIn: ComposioAppSignIn): string {
  switch (signIn) {
    case 'none':
      return `${app.name} 无需登录，可直接通过 Composio 工具使用。`
    case 'key':
      return `用户会在卡片打开的 Composio 页面输入 ${app.name} API 密钥，完成后会通知你。`
    case 'own':
      return ownSetUpNote(app)
    case 'composio':
      return `用户会在卡片登录 ${app.name}，完成后会通知你。`
  }
}

const ownSetUpNote = (app: ComposioSetupApp) =>
  `${app.name} 需先在 Composio 完成一次配置，之后才能登录：用户需在 Composio Auth Configs 添加自己的 ${app.name} 开发者应用。卡片会引导配置，连接后会通知你。`

const appLabel = (app: ComposioSetupApp) => `${app.name} (${app.slug})`

/** The line the bot reads when its owner starts a setup. */
export function composioSetupStartLine(
  from: ComposioSetupStartedFrom,
  app: ComposioSetupApp | undefined
): string {
  const what = app ? `for ${appLabel(app)}` : '尚未选择应用'
  const next = app
    ? `先运行 \`orca skills get orca-cli --reference composio\`，再按说明用 \`orca bot composio setup --app ${app.slug}\` 配置。`
    : '先运行 `orca skills get orca-cli --reference composio`，按说明配置，先询问目标应用。'
  return `用户从 ${FROM_LABEL[from]} 发起 Composio 配置，${what}。${next}`
}

export function composioSetupAnswerLine(card: string, answer: string): string {
  return `卡片 composio-setup/${card} 已回答：${answer}`
}

const ALREADY_SHOWN = '此卡片已在会话中。'

// By reason too: a Connect the bot asks for while an expiry's card is up is its own card, and reports.
const cardKey = (ref: ComposioSetupCardRef) =>
  `${ref.card}:${ref.app?.slug ?? ''}:${ref.hookId ?? ''}:${ref.trigger?.slug ?? ''}:${ref.reason ?? ''}`

export class ComposioSetup {
  /** Each bot's last card, so asking again doesn't stack a second copy under the live one. */
  private readonly lastCard = new Map<string, string>()

  constructor(
    private readonly composio: Pick<
      ComposioBots,
      'keyState' | 'connections' | 'app' | 'ensureTool'
    >,
    private readonly chat: ComposioSetupChat
  ) {}

  /** Owner: writes the "started from" line and hands the bot the setup. */
  async start(
    botId: string,
    from: ComposioSetupStartedFrom,
    app?: ComposioSetupApp
  ): Promise<void> {
    this.lastCard.delete(botId)
    await this.chat.tellBot(botId, composioSetupStartLine(from, app))
  }

  /**
   * Bot: writes the card the setup needs next. The key first; then the app's Connect; or, with the
   * app already connected, what the bot can use. Returns what it wrote, for the bot to read.
   */
  async card(
    botId: string,
    app?: ComposioSetupApp,
    step?: ComposioSetupCardRef['step']
  ): Promise<{ card: ComposioSetupCardRef | null; message: string }> {
    const sessionId = this.chat.chatOf(botId)
    const key = await this.composio.keyState()
    if (key !== 'ok') {
      const card: ComposioSetupCardRef = {
        botId,
        card: 'key',
        ...(app ? { app, step: { index: 1, total: 2 } } : {})
      }
      const shown = this.writeCard(sessionId, card)
      return {
        card,
        message:
          (shown ? '' : ALREADY_SHOWN) +
          (key === 'rejected'
            ? 'Composio 不再接受所保存的密钥，用户需在卡片添加新密钥。'
            : '用户会在卡片添加 Composio 密钥，添加后会通知你。')
      }
    }
    if (!app) {
      return {
        card: null,
        message: `Composio 密钥已配置，你的 Composio 用户为 ${composioUserOfBot(botId)}。用 --app <slug> 指定应用。`
      }
    }
    const signIn = await this.signInOf(app)
    if (signIn === 'none') {
      // Nothing to sign in to: the app is ready once the bot has its Composio tool.
      await this.composio.ensureTool(botId)
    }
    const connected = signIn === 'none' ? null : await this.connectedApp(botId, app.slug)
    const card: ComposioSetupCardRef =
      connected || signIn === 'none'
        ? { botId, card: 'ready', app }
        : { botId, card: 'connect', app, ...(step ? { step } : {}) }
    const shown = this.writeCard(sessionId, card)
    return {
      card,
      message:
        (shown ? '' : ALREADY_SHOWN) +
        (connected
          ? `${app.name} 已连接${connected.label ? ` as ${connected.label}` : ''}，请通过 Composio 工具使用。`
          : connectNote(app, signIn))
    }
  }

  /** Owner: the key card's key was saved, from its dialog. */
  async keyAdded(botId: string, app?: ComposioSetupApp): Promise<void> {
    const sessionId = this.chat.chatOf(botId)
    this.chat.write(
      sessionId,
      `已添加 Composio 密钥 · Composio 应用已加入 ${this.chat.botName(botId)} 的工具`
    )
    if (!app) {
      await this.chat.tellBot(botId, composioSetupAnswerLine('key', 'added'))
      return
    }
    // The app's next card, as the bot would ask for it, then what it shows.
    this.lastCard.delete(botId)
    const next = await this.card(botId, app, { index: 2, total: 2 })
    await this.chat.tellBot(
      botId,
      composioSetupAnswerLine(
        'key',
        `已添加；工作台显示 ${next.card?.card ?? 'connect'} ${app.slug} 卡片。${next.message}`
      )
    )
  }

  /** Owner: Not now on the key card. */
  async keyDeclined(botId: string): Promise<void> {
    await this.chat.tellBot(botId, composioSetupAnswerLine('key', '暂不连接'))
  }

  /** A Connect a card started ended: the connected line and Ready card, and the bot hears unless the
   *  card was an expiry's, which nobody asked the bot for. */
  async connectEnded(
    botId: string,
    app: ComposioSetupApp,
    connection: ComposioConnection | null,
    reason?: 'expired'
  ): Promise<void> {
    const slug = app.slug
    const quiet = reason === 'expired'
    if (!connection) {
      if (!quiet) {
        await this.chat.tellBot(
          botId,
          composioSetupAnswerLine('connect', `${slug} 未连接，登录尚未完成`)
        )
      }
      return
    }
    const sessionId = this.chat.chatOf(botId)
    const as = connection.label ? ` as ${connection.label}` : ''
    this.chat.write(sessionId, `${app.name} connected${as}`)
    this.writeCard(sessionId, { botId, card: 'ready', app })
    if (!quiet) {
      await this.chat.tellBot(botId, composioSetupAnswerLine('connect', `${slug} connected${as}`))
    }
  }

  /** Bot: the card that sends a Composio trigger's events to one of its webhooks. */
  eventsCard(
    botId: string,
    hookId: string,
    trigger: NonNullable<ComposioSetupCardRef['trigger']>,
    /** The where= Orca just added to the hook's automation, so it takes only this bot's events. */
    addedFilter?: string
  ): { message: string } {
    const added = addedFilter
      ? ` 工作台已将 ${addedFilter} 加入自动化过滤条件，只接收你的事件，不接收用户其他 Bot 的事件。`
      : ''
    const shown = this.writeCard(this.chat.chatOf(botId), {
      botId,
      card: 'events',
      hookId,
      trigger
    })
    return {
      message: `${shown ? '' : ALREADY_SHOWN}用户在卡片配置 ${trigger.name}，完成或选择手动操作后会通知你。${added}`
    }
  }

  /** Owner: the events card set everything up. */
  async eventsSetUp(botId: string, hookId: string, triggerName: string): Promise<void> {
    this.chat.write(this.chat.chatOf(botId), `Composio 事件已配置 · ${triggerName} 已启用`)
    await this.chat.tellBot(
      botId,
      composioSetupAnswerLine('events', `配置完成；${triggerName} 已启用，其调用发往钩子 ${hookId}`)
    )
  }

  /** Composio said one of the bot's sign-ins expired: the line and the Connect card to reconnect, for
   *  the owner only; the bot learns it when a call fails. */
  signInExpired(botId: string, app: ComposioSetupApp): void {
    const sessionId = this.chat.chatOf(botId)
    this.chat.write(sessionId, `${app.name} 登录已过期，需重连后继续使用`)
    this.lastCard.delete(botId)
    this.writeCard(sessionId, { botId, card: 'connect', app, reason: 'expired' })
  }

  /** Owner: they'd rather do it in Composio's dashboard. */
  async eventsByHand(botId: string, ingressHookId: string): Promise<void> {
    await this.chat.tellBot(
      botId,
      composioSetupAnswerLine(
        'events',
        `手动操作；卡片提供地址（钩子 ${ingressHookId}）和步骤，用户选择“完成”后会通知你`
      )
    )
  }

  /** Writes a card unless it is the bot's last one; true when written. */
  private writeCard(sessionId: string | undefined, ref: ComposioSetupCardRef): boolean {
    if (this.lastCard.get(ref.botId) === cardKey(ref)) {
      return false
    }
    this.lastCard.set(ref.botId, cardKey(ref))
    this.chat.write(sessionId, ref)
    return true
  }

  /** How the app signs in now; unread, the card offers a plain Connect. */
  private async signInOf(app: ComposioSetupApp): Promise<ComposioAppSignIn> {
    return (await this.composio.app(app.slug).catch(() => null))?.signIn ?? 'composio'
  }

  private async connectedApp(botId: string, slug: string): Promise<ComposioConnection | null> {
    const { connections } = await this.composio.connections(botId)
    return connections.find((entry) => entry.app === slug && entry.status === 'active') ?? null
  }
}
