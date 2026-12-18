import {
  botToolNameFrom,
  BotToolServerSchema,
  botToolInputError,
  type BotToolServer
} from './bot-tools'
import { extractLeadingEnvAssignments } from './shell/launch/command-environment'
import { tokenizeCustomCommandTemplate } from './source-control/ai/generation/commit-message-prompt'
import { englishTranslate, type CopyTranslate } from './i18n/english-translate'
import { parse as parseJsonc, type ParseError } from 'jsonc-parser'
import { agentMcpConfigEntry, type AgentMcpConfigEntry } from './mcp/agent-mcp-config-entry'
import {
  McpAddCommandError,
  mcpAddCommandKind,
  parseMcpAddCommand
} from './mcp/mcp-add-command-paste'

/** Throws in the reader's words (English for main and the CLI) when the paste is no server. */
export function parseBotToolPaste(
  source: string,
  platform: NodeJS.Platform,
  t: CopyTranslate = englishTranslate
): BotToolServer {
  const text = source.trim()
  const name = botToolNameFrom(text)
  if (/^[{[]/.test(text)) {
    throw new Error(
      t('bots.tools.paste.notConfig', '粘贴服务 URL 或启动命令，也可以在“编辑详情”中填写配置。')
    )
  }
  if (/^https?:|^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    const result = BotToolServerSchema.safeParse({ name, url: text })
    if (!result.success) {
      throw new Error(t('bots.tools.paste.badUrl', '请使用不内嵌凭据的 HTTP 或 HTTPS URL。'))
    }
    return result.data
  }
  const parsed = tokenizeCustomCommandTemplate(text, platform === 'win32' ? 'literal' : 'escape')
  if (!parsed.ok || parsed.spans.some((span) => span.divergesFromShell) || /[\r\n]/.test(text)) {
    throw new Error(
      t(
        'bots.tools.paste.badCommand',
        '请使用引号成对的单条启动命令，或手动填写详情。不支持 Shell 表达式。'
      )
    )
  }
  const {
    env,
    rest: [command, ...args]
  } = extractLeadingEnvAssignments(parsed.tokens)
  const input = {
    name: botToolNameFrom([command, ...args].join(' ')),
    command: command ?? '',
    args,
    env: Object.entries(env ?? {}).map(([key, value]) => ({ key, value }))
  }
  const error = botToolInputError(input, platform, t)
  if (error) {
    throw new Error(error)
  }
  return { name: input.name, command: input.command, args, ...(env ? { env } : {}) }
}

function pastedConfigServers(text: string): AgentMcpConfigEntry[] | null {
  const errors: ParseError[] = []
  // A copied `"name": {…}` fragment is the inside of an mcpServers block.
  const raw: unknown = parseJsonc(text.startsWith('"') ? `{${text}}` : text, errors, {
    allowTrailingComma: true
  })
  if (errors.length > 0 || typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null
  }
  const root = Object.fromEntries(Object.entries(raw))
  const block = root.mcpServers ?? root.servers
  if (block !== undefined) {
    if (typeof block !== 'object' || block === null || Array.isArray(block)) {
      return null
    }
    return Object.entries(block).flatMap(([name, entry]) => {
      const read = agentMcpConfigEntry(name, entry, 'mcp-json')
      return read ? [read] : []
    })
  }
  const single = agentMcpConfigEntry('', root, 'mcp-json')
  if (single) {
    return [single]
  }
  return Object.entries(root).flatMap(([name, entry]) => {
    const read = agentMcpConfigEntry(name, entry, 'mcp-json')
    return read ? [read] : []
  })
}

/** A `$NAME` the shell would fill in: anywhere but inside single quotes. */
function expandsVariable(line: string): boolean {
  let quoted = false
  for (let index = 0; index < line.length; index++) {
    const char = line[index]
    if (char === "'") {
      quoted = !quoted
    } else if (!quoted && char === '$' && /[A-Za-z_]/.test(line[index + 1] ?? '')) {
      return true
    }
  }
  return false
}

function pastedLineServer(
  line: string,
  platform: NodeJS.Platform,
  t: CopyTranslate
): BotToolServer {
  const parsed = tokenizeCustomCommandTemplate(line, platform === 'win32' ? 'literal' : 'escape')
  const kind = parsed.ok ? mcpAddCommandKind(parsed.tokens) : null
  if (!parsed.ok || kind === null) {
    return parseBotToolPaste(line, platform, t)
  }
  if (parsed.spans.some((span) => span.divergesFromShell) || expandsVariable(line)) {
    throw new Error(
      t(
        'mcpServers.paste.badCommand',
        '请在 mcp add 命令中填写实际值，工作台无法展开 $VARIABLES 或其他 Shell 表达式。'
      )
    )
  }
  try {
    return parseMcpAddCommand(parsed.tokens).server
  } catch (error) {
    if (error instanceof McpAddCommandError && error.reason === 'unsupported') {
      throw new Error(
        t(
          'mcpServers.paste.unsupported',
          '无法按当前配置添加此服务：它使用了 SSE、自有 OAuth 客户端或从环境读取的值。'
        )
      )
    }
    throw new Error(
      t('mcpServers.paste.badAddCommand', '请检查 mcp add 命令，须包含名称以及 URL 或启动命令。')
    )
  }
}

/**
 * The servers a Custom server paste names: a URL, a start command, an `mcpServers` JSON block
 * (or one entry of it), or `claude mcp add` / `claude mcp add-json` / `codex mcp add` lines.
 * Later servers with a name already taken replace the earlier one. Throws when it names none.
 */
export function parseMcpServersPaste(
  source: string,
  platform: NodeJS.Platform,
  t: CopyTranslate = englishTranslate
): BotToolServer[] {
  const text = source.trim()
  let servers: BotToolServer[]
  // A quoted executable path (a Windows "Program Files" one) is a command, not a JSON fragment.
  if (text.startsWith('{') || /^"[^"\\]*"\s*:/.test(text)) {
    const read = pastedConfigServers(text)
    if (read === null) {
      throw new Error(t('mcpServers.paste.badJson', 'Check the pasted JSON: it doesn’t parse.'))
    }
    servers = read.map((entry) => entry.server)
  } else {
    servers = text
      // A shell line continuation joins the lines exactly where it sits.
      .replace(/\\\r?\n/g, '')
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/^\$\s+/, ''))
      .filter((line) => line !== '' && !line.startsWith('#'))
      .map((line) => pastedLineServer(line, platform, t))
  }
  const byName = new Map(servers.map((server) => [server.name, server]))
  if (byName.size === 0) {
    throw new Error(
      t(
        'mcpServers.paste.none',
        '未找到可添加的服务。不支持 SSE、自有 OAuth 客户端、工具过滤器，以及从环境读取的值（${VAR}）。'
      )
    )
  }
  return [...byName.values()]
}
