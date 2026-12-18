import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Session } from 'electron'

const { directFetch, directSetProxy, fromPartition, readNetworkProxySettingsMock } = vi.hoisted(
  () => {
    const directSetProxy = vi.fn(async () => {})
    const directFetch = vi.fn(async () => new Response(null, { status: 404 }))
    const isolatedSession = { setProxy: directSetProxy, fetch: directFetch }
    const fromPartition = vi.fn(() => isolatedSession)
    const readNetworkProxySettingsMock = vi.fn(() => ({ httpProxyUrl: '' }))
    return { directFetch, directSetProxy, fromPartition, readNetworkProxySettingsMock }
  }
)

vi.mock('electron', () => ({
  session: {
    fromPartition
  }
}))

vi.mock('../browser/network/execution-routes/browser-network-proxy-settings-source', () => ({
  readNetworkProxySettings: readNetworkProxySettingsMock
}))

import {
  applyProxySettingsToSession,
  releaseProxySessionApplication
} from '../network/proxy-settings'
import {
  isDirectFallbackEligibleUrl,
  isLoopbackSocksProxyFailure,
  isLoopbackSocksProxyResolution,
  resetCloudAuthRouteStateForTests,
  resolveCloudAuthSession,
  resolveDirectFallbackAfterLoopbackSocksError
} from './electron-cloud-auth-route'

function createFakeProxySession(options: {
  proxy: string
  fetchImpl: (url: string, init?: RequestInit) => Promise<Response>
}): Session {
  return {
    resolveProxy: vi.fn(async () => options.proxy),
    setProxy: vi.fn(async () => {}),
    closeAllConnections: vi.fn(async () => {}),
    fetch: vi.fn(options.fetchImpl)
  } as unknown as Session
}

describe('electron-cloud-auth-route', () => {
  beforeEach(() => {
    resetCloudAuthRouteStateForTests()
    directFetch.mockReset().mockResolvedValue(new Response(null, { status: 404 }))
    directSetProxy.mockClear()
    fromPartition.mockClear()
    readNetworkProxySettingsMock.mockReturnValue({ httpProxyUrl: '' })
  })

  afterEach(() => {
    resetCloudAuthRouteStateForTests()
    vi.restoreAllMocks()
  })

  it('matches login.onorca.dev auth endpoints and share.onorca.dev artifact endpoints', () => {
    expect(isDirectFallbackEligibleUrl('https://login.onorca.dev/v1/desktop/auth/refresh')).toBe(
      true
    )
    expect(isDirectFallbackEligibleUrl('https://share.onorca.dev/v1/artifacts')).toBe(true)
    expect(isDirectFallbackEligibleUrl('https://share.onorca.dev/v1/artifacts?cursor=abc')).toBe(
      true
    )
    expect(isDirectFallbackEligibleUrl('https://share.onorca.dev/v1/artifacts/slug-123')).toBe(true)
    expect(isDirectFallbackEligibleUrl('https://share.onorca.dev/other')).toBe(false)
    expect(isDirectFallbackEligibleUrl('https://example.com/v1/artifacts')).toBe(false)
    expect(isDirectFallbackEligibleUrl('https://user:pass@share.onorca.dev/v1/artifacts')).toBe(
      false
    )
  })

  it('matches loopback SOCKS proxy resolutions including fallback chains', () => {
    expect(isLoopbackSocksProxyResolution('SOCKS5 127.0.0.1:13659')).toBe(true)
    expect(isLoopbackSocksProxyResolution('SOCKS 127.0.0.1:13659; DIRECT')).toBe(true)
    expect(isLoopbackSocksProxyResolution('SOCKS5 [::1]:1080')).toBe(true)
    expect(isLoopbackSocksProxyResolution('PROXY 127.0.0.1:7890')).toBe(false)
    expect(isLoopbackSocksProxyResolution('DIRECT')).toBe(false)
  })

  it('chooses verified direct access even when the proxy HEAD would succeed, and caches briefly', async () => {
    const proxySession = createFakeProxySession({
      proxy: 'SOCKS5 127.0.0.1:13659',
      fetchImpl: async () => new Response(null, { status: 204 })
    })

    const first = await resolveCloudAuthSession(
      proxySession,
      'https://share.onorca.dev/v1/artifacts'
    )
    expect(first).not.toBeNull()
    expect(fromPartition).toHaveBeenCalledWith('orca-cloud-auth-direct', { cache: false })
    expect(directSetProxy).toHaveBeenCalledWith({ mode: 'direct' })
    expect(proxySession.fetch).not.toHaveBeenCalled()
    expect(directFetch).toHaveBeenCalledTimes(1)
    expect(directFetch).toHaveBeenCalledWith(
      'https://share.onorca.dev/',
      expect.objectContaining({
        method: 'HEAD',
        credentials: 'omit',
        redirect: 'manual',
        cache: 'no-store'
      })
    )

    // Subsequent calls within TTL reuse the verified route.
    const second = await resolveCloudAuthSession(
      proxySession,
      'https://share.onorca.dev/v1/artifacts?cursor=page2'
    )
    expect(second).toBe(first)
    expect(directFetch).toHaveBeenCalledTimes(1)
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 30_001)
    await resolveCloudAuthSession(proxySession, 'https://share.onorca.dev/v1/artifacts')
    expect(directFetch).toHaveBeenCalledTimes(2)
  })

  it('leaves the proxy route intact when direct access is unavailable and does not cache failure', async () => {
    const proxySession = createFakeProxySession({
      proxy: 'SOCKS5 127.0.0.1:13659',
      fetchImpl: async () => new Response(null, { status: 204 })
    })
    directFetch.mockRejectedValueOnce(new Error('net::ERR_CONNECTION_REFUSED'))
    const url = 'https://login.onorca.dev/v1/desktop/auth/refresh'
    expect(await resolveCloudAuthSession(proxySession, url)).toBeNull()
    expect(await resolveCloudAuthSession(proxySession, url)).not.toBeNull()
    expect(directFetch).toHaveBeenCalledTimes(2)
    expect(proxySession.setProxy).not.toHaveBeenCalled()
  })

  it.each([
    'https://example.com/v1/desktop/auth/session',
    'https://login.onorca.dev.evil.example/v1/desktop/auth/session',
    'http://login.onorca.dev/v1/desktop/auth/session',
    'https://login.onorca.dev/other',
    'https://share.onorca.dev/v1/artifacts-evil',
    'https://user:pass@login.onorca.dev/v1/desktop/auth/refresh'
  ])('never probes or bypasses an unapproved URL: %s', async (url) => {
    const proxySession = createFakeProxySession({
      proxy: 'SOCKS5 127.0.0.1:13659',
      fetchImpl: async () => new Response(null)
    })
    expect(await resolveCloudAuthSession(proxySession, url)).toBeNull()
    expect(directFetch).not.toHaveBeenCalled()
    expect(fromPartition).not.toHaveBeenCalled()
  })

  it('rechecks explicit settings after probing and when reusing a cached route', async () => {
    const proxySession = createFakeProxySession({
      proxy: 'SOCKS5 127.0.0.1:13659',
      fetchImpl: async () => new Response(null)
    })
    const url = 'https://login.onorca.dev/v1/desktop/auth/refresh'
    directFetch.mockImplementationOnce(async () => {
      readNetworkProxySettingsMock.mockReturnValue({ httpProxyUrl: 'http://configured:8080' })
      return new Response(null)
    })
    expect(await resolveCloudAuthSession(proxySession, url)).toBeNull()
    readNetworkProxySettingsMock.mockReturnValue({ httpProxyUrl: '' })
    expect(await resolveCloudAuthSession(proxySession, url)).not.toBeNull()
    expect(directFetch).toHaveBeenCalledTimes(2)
    readNetworkProxySettingsMock.mockReturnValue({ httpProxyUrl: 'http://configured:8080' })
    expect(await resolveCloudAuthSession(proxySession, url)).toBeNull()
    expect(directFetch).toHaveBeenCalledTimes(2)
  })

  it('rejects a proxy change during direct probing and invalidates cached route eligibility', async () => {
    const proxySession = createFakeProxySession({
      proxy: 'SOCKS5 127.0.0.1:13659',
      fetchImpl: async () => new Response(null)
    })
    const url = 'https://login.onorca.dev/v1/desktop/auth/session'
    vi.mocked(proxySession.resolveProxy)
      .mockResolvedValueOnce('SOCKS5 127.0.0.1:13659')
      .mockResolvedValue('PROXY corporate:8080')
    expect(await resolveCloudAuthSession(proxySession, url)).toBeNull()
    vi.mocked(proxySession.resolveProxy).mockResolvedValue('SOCKS5 127.0.0.1:13659')
    expect(await resolveCloudAuthSession(proxySession, url)).not.toBeNull()
    vi.mocked(proxySession.resolveProxy).mockResolvedValue('DIRECT')
    expect(await resolveCloudAuthSession(proxySession, url)).toBeNull()
    expect(directFetch).toHaveBeenCalledTimes(2)
  })

  it('honors cancellation before and during credential-free probing', async () => {
    const proxySession = createFakeProxySession({
      proxy: 'SOCKS5 127.0.0.1:13659',
      fetchImpl: async () => new Response(null)
    })
    const url = 'https://login.onorca.dev/v1/desktop/auth/refresh'
    const controller = new AbortController()
    controller.abort(new Error('cancelled'))
    await expect(resolveCloudAuthSession(proxySession, url, controller.signal)).rejects.toThrow(
      'cancelled'
    )
    expect(directFetch).not.toHaveBeenCalled()
    const pending = new AbortController()
    directFetch.mockImplementationOnce(async () => {
      pending.abort(new Error('cancelled during probe'))
      return new Response(null)
    })
    await expect(resolveCloudAuthSession(proxySession, url, pending.signal)).rejects.toThrow(
      'cancelled during probe'
    )
  })

  it('allows direct fallback when proxy came from environment variable, but not explicit Orca settings', async () => {
    const envProxySession = createFakeProxySession({
      proxy: 'DIRECT',
      fetchImpl: async () => {
        throw new Error('net::ERR_SOCKS_CONNECTION_FAILED')
      }
    })
    await applyProxySettingsToSession(
      envProxySession,
      { httpProxyUrl: '', httpProxyBypassRules: '' },
      { env: { https_proxy: 'socks5h://127.0.0.1:13659' } }
    )
    vi.mocked(envProxySession.resolveProxy).mockResolvedValue('SOCKS5 127.0.0.1:13659')

    const envDirect = await resolveCloudAuthSession(
      envProxySession,
      'https://share.onorca.dev/v1/artifacts'
    )
    expect(envDirect).not.toBeNull()

    await releaseProxySessionApplication(envProxySession)

    // Explicit Orca settings proxy must never be bypassed.
    await applyProxySettingsToSession(envProxySession, {
      httpProxyUrl: 'socks5://127.0.0.1:13659',
      httpProxyBypassRules: ''
    })
    readNetworkProxySettingsMock.mockReturnValue({ httpProxyUrl: 'socks5://127.0.0.1:13659' })
    const settingsDirect = await resolveCloudAuthSession(
      envProxySession,
      'https://share.onorca.dev/v1/artifacts'
    )
    expect(settingsDirect).toBeNull()
    await releaseProxySessionApplication(envProxySession)
  })

  it('supports post-error fallback for idempotent requests unless outer signal is aborted', async () => {
    const proxySession = createFakeProxySession({
      proxy: 'SOCKS5 127.0.0.1:13659',
      fetchImpl: async () => new Response(null, { status: 204 })
    })

    const fallback = await resolveDirectFallbackAfterLoopbackSocksError(
      proxySession,
      'https://share.onorca.dev/v1/artifacts',
      new Error('net::ERR_INVALID_HANDLE')
    )
    expect(fallback).not.toBeNull()

    const abortedController = new AbortController()
    abortedController.abort()
    expect(
      isLoopbackSocksProxyFailure(
        new Error('net::ERR_SOCKET_NOT_CONNECTED'),
        abortedController.signal
      )
    ).toBe(false)
    const afterAbort = await resolveDirectFallbackAfterLoopbackSocksError(
      proxySession,
      'https://share.onorca.dev/v1/artifacts',
      new Error('net::ERR_SOCKET_NOT_CONNECTED'),
      abortedController.signal
    )
    expect(afterAbort).toBeNull()
  })
})
