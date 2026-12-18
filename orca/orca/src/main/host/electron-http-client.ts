import { net, session, type Session } from 'electron'
import type { MainHttpClient } from '../network/http-client'
import { hasElectronProxyCredentialsForSession } from '../network/electron-proxy-credentials'
import { getProxySessionApplicationReadiness } from '../network/proxy-settings'
import { waitForPromiseWithSignal } from '../../shared/concurrency/abort-signal-reason'
import { fetchWithProxyLogin } from './electron-proxy-login-fetch'
import {
  resolveCloudAuthSession,
  resolveDirectFallbackAfterLoopbackSocksError
} from './electron-cloud-auth-route'

function isHttpUrl(url: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(url).protocol)
  } catch {
    return false
  }
}

function isSafeIdempotentMethod(method: string | undefined): boolean {
  const normalized = (method ?? 'GET').toUpperCase()
  return normalized === 'GET' || normalized === 'HEAD'
}

async function hasConfiguredProxyCredentials(
  proxySession: Session,
  signal: AbortSignal | undefined
): Promise<boolean> {
  // Credentials are installed while a proxy policy applies; a cold request must wait for it.
  const readiness = getProxySessionApplicationReadiness(proxySession)
  if (readiness !== true && !(await waitForPromiseWithSignal(Promise.resolve(readiness), signal))) {
    return false
  }
  return hasElectronProxyCredentialsForSession(proxySession)
}

async function fetchFromDefaultSession(url: string, init?: RequestInit): Promise<Response> {
  const proxySession = session.defaultSession
  const hasProxyCredentials =
    isHttpUrl(url) && (await hasConfiguredProxyCredentials(proxySession, init?.signal ?? undefined))
  if (hasProxyCredentials) {
    return fetchWithProxyLogin(new Request(url, init), proxySession)
  }
  if (isHttpUrl(url)) {
    const cloudSession = await resolveCloudAuthSession(proxySession, url, init?.signal ?? undefined)
    if (cloudSession) {
      return cloudSession.fetch(url, { ...init, credentials: 'omit', redirect: 'error' })
    }
  }
  // Not ready falls through too: the default-session request guard cancels it.
  try {
    return await net.fetch(url, init)
  } catch (error) {
    // Fetch errors cannot prove a rotating-token POST was unsent, even for ERR_INVALID_HANDLE.
    if (isHttpUrl(url) && isSafeIdempotentMethod(init?.method)) {
      const directSession = await resolveDirectFallbackAfterLoopbackSocksError(
        proxySession,
        url,
        error,
        init?.signal ?? undefined
      )
      if (directSession) {
        return directSession.fetch(url, { ...init, credentials: 'omit', redirect: 'error' })
      }
    }
    throw error
  }
}

/** Chromium honors session/proxy state; read defaultSession per call because it throws before app readiness. */
export const electronHttpClient: MainHttpClient = {
  fetch: fetchFromDefaultSession,
  proxySession: () => session.defaultSession,
  partitionSession: (partition) => session.fromPartition(partition)
}
