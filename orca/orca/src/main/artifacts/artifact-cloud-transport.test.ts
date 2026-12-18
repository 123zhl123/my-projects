import { createServer, type RequestListener, type Server } from 'node:http'
import { afterEach, expect, it, vi } from 'vitest'
import { setMainHttpClient } from '../network/http-client'
import { artifactRequest } from './artifact-cloud-request'
import { refreshOrcaCloudSession } from '../orca-profiles/cloud-auth/profile-cloud-client'
import { getOrcaCloudAuthConfig } from '../orca-profiles/cloud-auth/profile-cloud-auth-config'

const directFetch = globalThis.fetch
let server: Server | undefined

afterEach(async () => {
  setMainHttpClient(null)
  vi.unstubAllGlobals()
  if (server) {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server!.close(() => resolve()))
    server = undefined
  }
})

async function routeThroughHost(handle: RequestListener): Promise<void> {
  server = createServer(handle)
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Missing fixture port')
  }
  setMainHttpClient({
    proxySession: () => null,
    fetch: (url, init) => {
      expect(init?.credentials).toBe('omit')
      expect(init?.redirect).toBe('error')
      const path = new URL(url)
      return directFetch(`http://127.0.0.1:${address.port}${path.pathname}${path.search}`, init)
    }
  })
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Direct route unavailable')))
}

it('uses the host route for a safe read and recovers one dropped connection', async () => {
  let requests = 0
  await routeThroughHost((request, response) => {
    expect(request.headers.authorization).toBe('Bearer fixture-access')
    expect(request.headers.cookie).toBeUndefined()
    if (++requests === 1) {
      request.socket.destroy()
      return
    }
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({ artifacts: [] }))
  })
  await expect(artifactRequest('https://share.onorca.dev', 'fixture-access', '')).resolves.toEqual({
    artifacts: []
  })
  expect(requests).toBe(2)
})

it('never replays an unanswered write or a read after its account fence was revoked', async () => {
  let requests = 0
  await routeThroughHost((request) => {
    requests++
    request.socket.destroy()
  })
  await expect(
    artifactRequest('https://share.onorca.dev', 'fixture-access', '', {
      method: 'POST',
      body: { content: 'fixture' }
    })
  ).rejects.toThrow()
  expect(requests).toBe(1)
  await expect(
    artifactRequest('https://share.onorca.dev', 'fixture-access', '', {
      rateLimitReplay: {
        claim: () => true,
        assertCanReplay: () => {
          throw new Error('Signed out')
        }
      }
    })
  ).rejects.toThrow('Signed out')
  expect(requests).toBe(2)
})

it('does not forward artifact credentials to a redirect destination', async () => {
  const paths: string[] = []
  await routeThroughHost((request, response) => {
    paths.push(request.url!)
    response.writeHead(302, { location: '/unexpected-credential-recipient' })
    response.end()
  })
  await expect(artifactRequest('https://share.onorca.dev', 'fixture-access', '')).rejects.toThrow()
  expect(paths).toEqual(['/v1/artifacts', '/v1/artifacts'])
})

it('refreshes through the same host route and preserves the auth server rejection', async () => {
  const config = getOrcaCloudAuthConfig({}, true)
  if (!config.configured) {
    throw new Error('Missing fixture auth config')
  }
  let submitted = ''
  await routeThroughHost((request, response) => {
    request.on('data', (chunk) => {
      submitted += chunk.toString()
    })
    request.on('end', () => {
      response.writeHead(401, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ error: 'invalid_refresh_token' }))
    })
  })
  await expect(
    refreshOrcaCloudSession(config.config, {
      accessToken: 'fixture-access',
      refreshToken: 'fixture-refresh',
      expiresAt: 0,
      capabilities: { flags: {}, refreshedAt: 0 }
    })
  ).rejects.toMatchObject({ statusCode: 401, errorCode: 'invalid_refresh_token' })
  expect(JSON.parse(submitted)).toEqual({ refreshToken: 'fixture-refresh' })
})
