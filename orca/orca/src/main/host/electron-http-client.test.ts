import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const { directFetch, netFetch, proxySession, fromPartition, settings } = vi.hoisted(() => {
  const directFetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response(null))
  const netFetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response(null))
  const proxySession = {
    resolveProxy: vi.fn(async () => 'SOCKS5 127.0.0.1:13659')
  }
  const directSession = { setProxy: vi.fn(async () => {}), fetch: directFetch }
  return {
    directFetch,
    netFetch,
    proxySession,
    fromPartition: vi.fn(() => directSession),
    settings: vi.fn(() => ({ httpProxyUrl: '' }))
  }
})

vi.mock('electron', () => ({
  net: { fetch: netFetch },
  session: { defaultSession: proxySession, fromPartition }
}))
vi.mock('../browser/network/execution-routes/browser-network-proxy-settings-source', () => ({
  readNetworkProxySettings: settings
}))

import { electronHttpClient } from './electron-http-client'
import { resetCloudAuthRouteStateForTests } from './electron-cloud-auth-route'

beforeEach(() => {
  resetCloudAuthRouteStateForTests()
  directFetch.mockReset().mockResolvedValue(new Response(null, { status: 404 }))
  netFetch.mockReset().mockResolvedValue(new Response(null))
  fromPartition.mockClear()
  proxySession.resolveProxy.mockReset().mockResolvedValue('SOCKS5 127.0.0.1:13659')
  settings.mockReturnValue({ httpProxyUrl: '' })
})

afterEach(() => resetCloudAuthRouteStateForTests())

it.each([
  ['POST', 'https://login.onorca.dev/v1/desktop/auth/session'],
  ['POST', 'https://login.onorca.dev/v1/desktop/auth/profile'],
  ['POST', 'https://login.onorca.dev/v1/desktop/auth/capabilities'],
  ['POST', 'https://login.onorca.dev/v1/desktop/auth/refresh'],
  ['GET', 'https://share.onorca.dev/v1/artifacts'],
  ['PUT', 'https://share.onorca.dev/v1/artifacts/example'],
  ['POST', 'https://share.onorca.dev/v1/artifacts']
])(
  'selects verified direct access before sending a cloud request once: %s %s',
  async (method, url) => {
    const init = {
      method,
      headers: { authorization: 'Bearer test-access' },
      ...(method === 'GET' ? {} : { body: '{"refreshToken":"test-refresh"}' })
    }
    await electronHttpClient.fetch(url, init)
    expect(netFetch).not.toHaveBeenCalled()
    expect(directFetch).toHaveBeenCalledTimes(2)
    const [probeUrl, probe] = directFetch.mock.calls[0]
    expect(probeUrl).toBe(`${new URL(url).origin}/`)
    expect(probe).toEqual({
      method: 'HEAD',
      credentials: 'omit',
      redirect: 'manual',
      cache: 'no-store',
      signal: expect.any(AbortSignal)
    })
    expect(directFetch.mock.calls[1]).toEqual([
      url,
      {
        ...init,
        credentials: 'omit',
        redirect: 'error'
      }
    ])
  }
)

it.each([
  'net::ERR_INVALID_HANDLE',
  'net::ERR_SOCKS_CONNECTION_FAILED',
  'net::ERR_PROXY_CONNECTION_FAILED',
  'net::ERR_CONNECTION_REFUSED',
  'net::ERR_CONNECTION_RESET',
  'net::ERR_CONNECTION_CLOSED',
  'net::ERR_TIMED_OUT'
])('never replays a refresh POST after an uncertain direct request failure: %s', async (code) => {
  const error = new Error(code)
  directFetch.mockResolvedValueOnce(new Response(null, { status: 404 })).mockRejectedValue(error)
  await expect(
    electronHttpClient.fetch('https://login.onorca.dev/v1/desktop/auth/refresh', {
      method: 'POST',
      body: '{"refreshToken":"test-refresh"}'
    })
  ).rejects.toBe(error)
  expect(directFetch).toHaveBeenCalledTimes(2)
  expect(directFetch.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1)
  expect(netFetch).not.toHaveBeenCalled()
})

it.each([
  new Error('net::ERR_INVALID_HANDLE'),
  new Error('net::ERR_SOCKS_CONNECTION_FAILED'),
  new Error('net::ERR_PROXY_CONNECTION_FAILED'),
  new Error('net::ERR_CONNECTION_REFUSED'),
  new Error('net::ERR_CONNECTION_RESET'),
  new DOMException('deadline exceeded', 'TimeoutError'),
  new DOMException('cancelled', 'AbortError')
])('never retries a proxied POST when direct probing fails: %s', async (error) => {
  directFetch.mockRejectedValue(new Error('direct unavailable'))
  netFetch.mockRejectedValue(error)
  await expect(
    electronHttpClient.fetch('https://login.onorca.dev/v1/desktop/auth/refresh', {
      method: 'POST',
      body: '{"refreshToken":"test-refresh"}'
    })
  ).rejects.toBe(error)
  expect(directFetch).toHaveBeenCalledTimes(1)
  expect(directFetch.mock.calls[0][1]?.method).toBe('HEAD')
  expect(netFetch).toHaveBeenCalledTimes(1)
})

it('can retry a failed artifact GET once after direct access becomes available', async () => {
  directFetch.mockRejectedValueOnce(new Error('direct unavailable'))
  netFetch.mockRejectedValue(new Error('net::ERR_CONNECTION_RESET'))
  await electronHttpClient.fetch('https://share.onorca.dev/v1/artifacts')
  expect(netFetch).toHaveBeenCalledTimes(1)
  expect(directFetch.mock.calls.map(([, init]) => init?.method ?? 'GET')).toEqual([
    'HEAD',
    'HEAD',
    'GET'
  ])
})

it('never redirects the original credential-bearing request even if the caller allows redirects', async () => {
  directFetch.mockResolvedValueOnce(new Response(null, { status: 302 }))
  await electronHttpClient.fetch('https://login.onorca.dev/v1/desktop/auth/session', {
    method: 'POST',
    redirect: 'follow',
    credentials: 'include',
    body: 'test-authorization-code'
  })
  expect(directFetch.mock.calls[1][1]).toMatchObject({ redirect: 'error', credentials: 'omit' })
})

it.each([
  [
    'http://configured:8080',
    'SOCKS5 127.0.0.1:13659',
    'https://login.onorca.dev/v1/desktop/auth/refresh'
  ],
  ['', 'SOCKS5 corporate:1080', 'https://login.onorca.dev/v1/desktop/auth/refresh'],
  ['', 'PROXY 127.0.0.1:8080', 'https://share.onorca.dev/v1/artifacts'],
  ['', 'SOCKS5 127.0.0.1:13659', 'https://api.anthropic.com/v1/messages']
])(
  'preserves explicit settings and unrelated proxy routes: %s %s %s',
  async (httpProxyUrl, proxy, url) => {
    settings.mockReturnValue({ httpProxyUrl })
    proxySession.resolveProxy.mockResolvedValue(proxy)
    netFetch.mockRejectedValue(new Error('net::ERR_INVALID_HANDLE'))
    await expect(electronHttpClient.fetch(url)).rejects.toThrow('net::ERR_INVALID_HANDLE')
    expect(directFetch).not.toHaveBeenCalled()
    expect(fromPartition).not.toHaveBeenCalled()
    expect(netFetch).toHaveBeenCalledTimes(1)
  }
)
