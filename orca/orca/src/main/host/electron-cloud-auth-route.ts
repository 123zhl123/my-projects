import { session, type Session } from 'electron'
import { throwIfSignalAborted } from '../../shared/concurrency/abort-signal-reason'
import { readNetworkProxySettings } from '../browser/network/execution-routes/browser-network-proxy-settings-source'
import { cancelUnreadResponseBody } from '../lib/unread-response-body'
import { isImplicitProxySessionApplicationReady } from '../network/proxy-settings'

const CLOUD_AUTH_ORIGIN = 'https://login.onorca.dev'
const ARTIFACT_CLOUD_ORIGIN = 'https://share.onorca.dev'
const LOOPBACK_SOCKS_PROXY = /^SOCKS5? (?:127\.0\.0\.1|localhost|\[::1\]):\d+$/i
const DIRECT_FALLBACK_CACHE_TTL_MS = 30_000
const LOOPBACK_SOCKS_PROXY_ERROR_CODES = [
  'net::ERR_SOCKET_NOT_CONNECTED',
  'net::ERR_SOCKS_CONNECTION_FAILED',
  'net::ERR_PROXY_CONNECTION_FAILED',
  'net::ERR_INVALID_HANDLE',
  'net::ERR_SSL_PROTOCOL_ERROR',
  'net::ERR_CONNECTION_RESET',
  'net::ERR_CONNECTION_CLOSED',
  'net::ERR_CONNECTION_REFUSED',
  'net::ERR_TIMED_OUT'
] as const

let directSession: Promise<Session> | undefined
const directFallbackUntil = new Map<string, number>()

export function isDirectFallbackEligibleUrl(url: string): boolean {
  let target: URL
  try {
    target = new URL(url)
  } catch {
    return false
  }
  if (target.username || target.password) {
    return false
  }
  if (target.origin === CLOUD_AUTH_ORIGIN && target.pathname.startsWith('/v1/desktop/auth/')) {
    return true
  }
  if (
    target.origin === ARTIFACT_CLOUD_ORIGIN &&
    (target.pathname === '/v1/artifacts' || target.pathname.startsWith('/v1/artifacts/'))
  ) {
    return true
  }
  return false
}

export function isLoopbackSocksProxyResolution(proxy: string): boolean {
  const firstHop = proxy.split(';')[0]?.trim() ?? ''
  return LOOPBACK_SOCKS_PROXY.test(firstHop)
}

export function isLoopbackSocksProxyFailure(error: unknown, outerSignal?: AbortSignal): boolean {
  if (outerSignal?.aborted) {
    return false
  }
  if (!(error instanceof Error)) {
    return false
  }
  if (error.name === 'TimeoutError' || error.name === 'AbortError') {
    return true
  }
  return LOOPBACK_SOCKS_PROXY_ERROR_CODES.some((code) => error.message.includes(code))
}

function usesImplicitProxy(proxySession: Session): boolean {
  return (
    isImplicitProxySessionApplicationReady(proxySession) &&
    !readNetworkProxySettings()?.httpProxyUrl?.trim()
  )
}

function fallbackCacheKey(origin: string, proxy: string): string {
  return `${origin}\0${proxy}`
}

function hasFreshDirectFallback(origin: string, proxy: string, now = Date.now()): boolean {
  const key = fallbackCacheKey(origin, proxy)
  const expiresAt = directFallbackUntil.get(key)
  if (expiresAt === undefined) {
    return false
  }
  if (now >= expiresAt) {
    directFallbackUntil.delete(key)
    return false
  }
  return true
}

function rememberDirectFallback(origin: string, proxy: string, now = Date.now()): void {
  directFallbackUntil.set(fallbackCacheKey(origin, proxy), now + DIRECT_FALLBACK_CACHE_TTL_MS)
}

function getDirectSession(): Promise<Session> {
  directSession ??= (async () => {
    const isolated = session.fromPartition('orca-cloud-auth-direct', { cache: false })
    await isolated.setProxy({ mode: 'direct' })
    return isolated
  })().catch((error: unknown) => {
    directSession = undefined
    throw error
  })
  return directSession
}

export function resetCloudAuthRouteStateForTests(): void {
  directSession = undefined
  directFallbackUntil.clear()
}

export async function resolveCloudAuthSession(
  proxySession: Session,
  url: string,
  signal?: AbortSignal
): Promise<Session | null> {
  if (!isDirectFallbackEligibleUrl(url) || !usesImplicitProxy(proxySession)) {
    return null
  }
  throwIfSignalAborted(signal)
  const target = new URL(url)
  const proxy = await proxySession.resolveProxy(url)
  if (!isLoopbackSocksProxyResolution(proxy)) {
    return null
  }
  if (hasFreshDirectFallback(target.origin, proxy)) {
    const isolated = await getDirectSession()
    throwIfSignalAborted(signal)
    return (await proxySession.resolveProxy(url)) === proxy && usesImplicitProxy(proxySession)
      ? isolated
      : null
  }
  // A healthy proxy HEAD cannot predict the next SOCKS handshake; choose direct before sending tokens.
  try {
    const isolated = await getDirectSession()
    const timeout = AbortSignal.timeout(3_000)
    const response = await isolated.fetch(`${target.origin}/`, {
      method: 'HEAD',
      credentials: 'omit',
      redirect: 'manual',
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    })
    await cancelUnreadResponseBody(response)
  } catch {
    throwIfSignalAborted(signal)
    return null
  }
  const isolated = await getDirectSession()
  throwIfSignalAborted(signal)
  if ((await proxySession.resolveProxy(url)) !== proxy || !usesImplicitProxy(proxySession)) {
    return null
  }
  rememberDirectFallback(target.origin, proxy)
  return isolated
}

/** Only GET/HEAD callers may retry after a failure; POST fetch errors cannot prove tokens are unspent. */
export async function resolveDirectFallbackAfterLoopbackSocksError(
  proxySession: Session,
  url: string,
  error: unknown,
  signal?: AbortSignal
): Promise<Session | null> {
  if (
    !isDirectFallbackEligibleUrl(url) ||
    !isLoopbackSocksProxyFailure(error, signal) ||
    !usesImplicitProxy(proxySession)
  ) {
    return null
  }
  return resolveCloudAuthSession(proxySession, url, signal)
}
