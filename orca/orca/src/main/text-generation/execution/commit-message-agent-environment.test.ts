import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PROXY_ENVIRONMENT_KEYS } from '../../../shared/network/network-proxy'
import { structuredAgentSettingsEnv } from '../../runtime/agent-session/environment/structured-agent-launch-env'
import {
  prepareLocalCommitMessageAgentEnv,
  type CommitMessageAgentEnvironmentResolvers
} from './commit-message-agent-environment'

const agents = [
  'antigravity',
  'codex',
  'cfuse',
  'claude',
  'opencode',
  'opencode2',
  'pi',
  'omp',
  'grok'
]

function resolvers(
  agentId: string,
  agentEnv: Record<string, string> = {}
): CommitMessageAgentEnvironmentResolvers {
  return {
    resolveBaseEnvironment: async () => ({ PATH: '/shell/bin', CLAUDECODE: 'parent' }),
    resolveAgentLaunchEnv: (agent) =>
      structuredAgentSettingsEnv(agent, {
        httpProxyUrl: 'socks5://127.0.0.1:13659',
        httpProxyBypassRules: 'localhost;internal.example',
        agentDefaultEnv: { [agentId]: agentEnv }
      })
  }
}

async function environment(
  agentId: string,
  sources: CommitMessageAgentEnvironmentResolvers,
  runtime: 'host' | 'wsl' = 'host'
): Promise<NodeJS.ProcessEnv> {
  const prepared = await prepareLocalCommitMessageAgentEnv(agentId, sources, { runtime })
  expect(prepared.ok).toBe(true)
  if (!prepared.ok) {
    throw new Error(prepared.error)
  }
  return prepared.env ?? {}
}

describe('background agent environment precedence and host boundary', () => {
  beforeEach(() => {
    for (const key of PROXY_ENVIRONMENT_KEYS) {
      vi.stubEnv(key, undefined)
    }
  })
  afterEach(() => vi.unstubAllEnvs())

  it.each(agents)('applies settings to %s after cleaning parent identity', async (agent) => {
    const env = await environment(agent, resolvers(agent, { TEXT_TASK_TOKEN: 'configured' }))
    expect(env).toMatchObject({
      PATH: '/shell/bin',
      HTTP_PROXY: 'socks5://127.0.0.1:13659',
      http_proxy: 'socks5://127.0.0.1:13659',
      HTTPS_PROXY: 'socks5://127.0.0.1:13659',
      https_proxy: 'socks5://127.0.0.1:13659',
      ALL_PROXY: 'socks5://127.0.0.1:13659',
      all_proxy: 'socks5://127.0.0.1:13659',
      NO_PROXY: 'localhost,internal.example',
      no_proxy: 'localhost,internal.example',
      TEXT_TASK_TOKEN: 'configured'
    })
    expect(env.CLAUDECODE).toBeUndefined()
  })

  it.each(['HTTPS_PROXY', 'https_proxy'])(
    'honors %s including empty values across aliases',
    async (key) => {
      vi.stubEnv('HTTPS_PROXY', 'http://inherited.example:8080')
      vi.stubEnv('https_proxy', 'http://inherited.example:8080')
      for (const value of ['', 'http://agent.example:8080']) {
        const env = await environment('antigravity', resolvers('antigravity', { [key]: value }))
        expect(env[key]).toBe(value)
        expect(env[key === 'HTTPS_PROXY' ? 'https_proxy' : 'HTTPS_PROXY']).toBeUndefined()
      }
    }
  )

  it('retains process proxies like native providers when the shell unsets them', async () => {
    vi.stubEnv('HTTPS_PROXY', 'socks5h://127.0.0.1:13659')
    const sources = resolvers('antigravity')
    sources.resolveAgentLaunchEnv = (agent) => structuredAgentSettingsEnv(agent, {})
    expect(await environment('antigravity', sources)).toMatchObject({
      HTTPS_PROXY: 'socks5h://127.0.0.1:13659',
      PATH: '/shell/bin'
    })
    sources.resolveBaseEnvironment = async () => ({ HTTPS_PROXY: 'http://shell.example:8080' })
    expect((await environment('antigravity', sources)).HTTPS_PROXY).toBe(
      'http://shell.example:8080'
    )
  })

  it('applies explicit session values and shell-config overrides after inherited cleanup', async () => {
    vi.stubEnv('ORCA_OPENCODE_SOURCE_CONFIG_DIR', '/parent/config')
    const env = await environment(
      'opencode',
      resolvers('opencode', { OPENCODE_CONFIG_DIR: '/user/config', CLAUDECODE: 'explicit' })
    )
    expect(env.OPENCODE_CONFIG_DIR).toBe('/user/config')
    expect(env.CLAUDECODE).toBe('explicit')
  })

  it('pins account homes and Claude runtime auth after settings', async () => {
    const codex = resolvers('codex', { CODEX_HOME: '/user/codex' })
    codex.prepareForCodexLaunch = async () => '/account/codex'
    expect(await environment('codex', codex)).toMatchObject({
      CODEX_HOME: '/account/codex',
      HTTPS_PROXY: 'socks5://127.0.0.1:13659'
    })
    const claude = resolvers('claude', { CLAUDE_CONFIG_DIR: '/user/claude' })
    claude.prepareForClaudeLaunch = async () => ({
      configDir: '/account/claude',
      provenance: 'test',
      envPatch: { CLAUDE_CONFIG_DIR: '/account/claude' }
    })
    expect(await environment('claude', claude)).toMatchObject({
      CLAUDE_CONFIG_DIR: '/account/claude',
      HTTPS_PROXY: 'socks5://127.0.0.1:13659'
    })
  })

  it.each(agents)('keeps host proxies and config out of WSL %s', async (agent) => {
    vi.stubEnv('HTTPS_PROXY', 'socks5h://127.0.0.1:13659')
    vi.stubEnv('CODEX_HOME', '/host/codex')
    vi.stubEnv('OPENCODE_CONFIG_DIR', '/host/opencode')
    const sources = resolvers(agent, { HOME: '/host/home', TEXT_TASK_TOKEN: 'host-only' })
    sources.resolveBaseEnvironment = async () => {
      throw new Error('host shell read in WSL')
    }
    sources.resolveAgentLaunchEnv = () => {
      throw new Error('host settings read in WSL')
    }
    expect(await environment(agent, sources, 'wsl')).toEqual({})
  })

  it('maps Codex UNC homes to guest paths and retains guest Claude auth', async () => {
    const sources = resolvers('codex')
    sources.prepareForCodexLaunch = async () => '\\\\wsl.localhost\\Ubuntu\\home\\user\\.codex'
    expect(await environment('codex', sources, 'wsl')).toEqual({ CODEX_HOME: '/home/user/.codex' })
    sources.prepareForClaudeLaunch = async () => ({
      configDir: '\\\\wsl.localhost\\Ubuntu\\home\\user\\.claude',
      runtime: 'wsl',
      provenance: 'test',
      envPatch: { CLAUDE_CONFIG_DIR: '/home/user/.claude' }
    })
    expect(await environment('claude', sources, 'wsl')).toEqual({
      CLAUDE_CONFIG_DIR: '/home/user/.claude'
    })
  })
})
