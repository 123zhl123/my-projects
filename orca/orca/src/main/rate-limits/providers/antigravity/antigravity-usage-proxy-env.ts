import {
  normalizeProxyBypassRules,
  PROXY_ENV_KEYS,
  type NetworkProxySettings
} from '../../../../shared/network/network-proxy'
import { readNetworkProxySettings } from '../../../browser/network/execution-routes/browser-network-proxy-settings-source'

const PROXY_PROTOCOLS = new Set(['http:', 'https:', 'socks5:', 'socks5h:'])

function validProxyUrl(value: string | null | undefined): string | undefined {
  if (!value?.trim()) {
    return undefined
  }
  try {
    const url = new URL(value.trim())
    return url.hostname && PROXY_PROTOCOLS.has(url.protocol) ? value.trim() : undefined
  } catch {
    return undefined
  }
}

function proxyVariables(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(
    PROXY_ENV_KEYS.flatMap((key) => {
      const value = validProxyUrl(env[key])
      return value ? [[key, value]] : []
    })
  )
}

export function antigravityUsageProxyEnv(
  shellEnv: NodeJS.ProcessEnv,
  settings: NetworkProxySettings | null = readNetworkProxySettings(),
  processEnv: NodeJS.ProcessEnv = process.env
): NodeJS.ProcessEnv {
  const configuredUrl = validProxyUrl(settings?.httpProxyUrl)
  let proxies = configuredUrl
    ? Object.fromEntries(PROXY_ENV_KEYS.map((key) => [key, configuredUrl]))
    : proxyVariables(shellEnv)
  let inheritedEnv: NodeJS.ProcessEnv = {}
  if (Object.keys(proxies).length === 0) {
    proxies = proxyVariables(processEnv)
    inheritedEnv = processEnv
  }
  if (Object.keys(proxies).length === 0) {
    return shellEnv
  }

  // Keep both NO_PROXY spellings; Go prefers uppercase instead of merging them.
  const bypassRules = [
    shellEnv.NO_PROXY,
    shellEnv.no_proxy,
    inheritedEnv.NO_PROXY,
    inheritedEnv.no_proxy,
    configuredUrl ? settings?.httpProxyBypassRules : undefined
  ].flatMap((rules) => normalizeProxyBypassRules(rules).split(';').filter(Boolean))
  const noProxy = [...new Set(bypassRules)].join(',')
  const env = { ...shellEnv }
  for (const key of PROXY_ENV_KEYS) {
    delete env[key]
  }
  return { ...env, ...proxies, NO_PROXY: noProxy, no_proxy: noProxy }
}
