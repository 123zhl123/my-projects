import { afterEach, expect, it } from 'vitest'
import { setNetworkProxySettingsSource } from '../../../browser/network/execution-routes/browser-network-proxy-settings-source'
import { antigravityUsageProxyEnv } from './antigravity-usage-proxy-env'

afterEach(() => setNetworkProxySettingsSource(null))

it('prefers explicit settings over shell and process proxies, preserving shell bypass rules', () => {
  const shell = {
    PATH: '/usr/bin',
    HTTP_PROXY: 'http://shell:8080',
    https_proxy: 'https://shell:8081',
    NO_PROXY: 'corp.internal;localhost',
    no_proxy: 'local.internal,localhost'
  }
  const env = antigravityUsageProxyEnv(
    shell,
    { httpProxyUrl: 'http://configured:3128', httpProxyBypassRules: 'localhost;10.0.0.0/8' },
    { ALL_PROXY: 'socks5h://process:1080', NO_PROXY: '*' }
  )
  expect(env).toEqual({
    PATH: '/usr/bin',
    HTTP_PROXY: 'http://configured:3128',
    http_proxy: 'http://configured:3128',
    HTTPS_PROXY: 'http://configured:3128',
    https_proxy: 'http://configured:3128',
    ALL_PROXY: 'http://configured:3128',
    all_proxy: 'http://configured:3128',
    NO_PROXY: 'corp.internal,localhost,local.internal,10.0.0.0/8',
    no_proxy: 'corp.internal,localhost,local.internal,10.0.0.0/8'
  })
  expect(shell.HTTP_PROXY).toBe('http://shell:8080')
  expect(shell.NO_PROXY).toBe('corp.internal;localhost')
})

it('reads the settings source when callers do not supply settings', () => {
  setNetworkProxySettingsSource(() => ({ httpProxyUrl: 'https://configured:3128' }))
  expect(
    antigravityUsageProxyEnv({}, undefined, { HTTPS_PROXY: 'http://process:8080' })
  ).toMatchObject({ HTTPS_PROXY: 'https://configured:3128' })
})

it.each(['HTTP_PROXY', 'http_proxy', 'HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy'])(
  'prefers a valid shell %s without filling from the process proxy',
  (key) => {
    const shell = { PATH: '/shell/bin', [key]: 'socks5h://shell:1080', no_proxy: 'shell.internal' }
    expect(
      antigravityUsageProxyEnv(
        shell,
        {},
        {
          HTTPS_PROXY: 'http://process:8080',
          NO_PROXY: '*',
          PROCESS_ONLY_SECRET: 'must-not-inherit'
        }
      )
    ).toEqual({
      PATH: '/shell/bin',
      [key]: 'socks5h://shell:1080',
      NO_PROXY: 'shell.internal',
      no_proxy: 'shell.internal'
    })
  }
)

it.each(['http', 'https', 'socks5', 'socks5h'])(
  'inherits valid %s process proxies after the shell unsets proxies',
  (protocol) => {
    const proxy = `${protocol}://process:1080`
    const shell = {
      PATH: '/shell/bin',
      HOME: '/shell/home',
      HTTPS_PROXY: '',
      http_proxy: 'not-a-url',
      NO_PROXY: 'corp.internal,localhost',
      no_proxy: 'shell.internal;localhost'
    }
    const processEnv = {
      HTTPS_PROXY: proxy,
      https_proxy: proxy,
      ALL_PROXY: proxy,
      all_proxy: proxy,
      HTTP_PROXY: proxy,
      http_proxy: proxy,
      NO_PROXY: 'localhost,process.internal',
      no_proxy: 'lower.internal;process.internal',
      HOME: '/process/home',
      PROCESS_ONLY_SECRET: 'must-not-inherit'
    }
    expect(antigravityUsageProxyEnv(shell, {}, processEnv)).toEqual({
      PATH: '/shell/bin',
      HOME: '/shell/home',
      HTTPS_PROXY: proxy,
      https_proxy: proxy,
      ALL_PROXY: proxy,
      all_proxy: proxy,
      HTTP_PROXY: proxy,
      http_proxy: proxy,
      NO_PROXY: 'corp.internal,localhost,shell.internal,process.internal,lower.internal',
      no_proxy: 'corp.internal,localhost,shell.internal,process.internal,lower.internal'
    })
    expect(shell.HTTPS_PROXY).toBe('')
    expect(processEnv.NO_PROXY).toBe('localhost,process.internal')
  }
)

it('keeps a lowercase process proxy when its uppercase counterpart is invalid', () => {
  expect(
    antigravityUsageProxyEnv({}, null, {
      HTTPS_PROXY: 'invalid',
      https_proxy: ' socks5h://process:1080 '
    })
  ).toEqual({ https_proxy: 'socks5h://process:1080', NO_PROXY: '', no_proxy: '' })
})

it.each([
  'not-a-url',
  'ftp://unsupported:21',
  'socks://unsupported:1080',
  'socks4://unsupported:1080'
])('falls back past unusable proxies (%s)', (invalid) => {
  expect(
    antigravityUsageProxyEnv(
      { HTTPS_PROXY: invalid },
      { httpProxyUrl: invalid, httpProxyBypassRules: '*' },
      { HTTPS_PROXY: 'socks5h://process:1080' }
    )
  ).toEqual({ HTTPS_PROXY: 'socks5h://process:1080', NO_PROXY: '', no_proxy: '' })
})

it('accepts an explicitly configured socks5h proxy without changing the shared settings policy', () => {
  expect(
    antigravityUsageProxyEnv({}, { httpProxyUrl: 'socks5h://configured:1080' }, {})
  ).toMatchObject({
    HTTPS_PROXY: 'socks5h://configured:1080',
    ALL_PROXY: 'socks5h://configured:1080'
  })
})

it('leaves the shell environment unchanged when no source provides a usable proxy', () => {
  const shell = { PATH: '/usr/bin', HTTPS_PROXY: '', NO_PROXY: 'corp.internal', no_proxy: 'local' }
  expect(antigravityUsageProxyEnv(shell, {}, { NO_PROXY: '*' })).toBe(shell)
  expect(antigravityUsageProxyEnv(shell, null, { HTTPS_PROXY: 'ftp://unsupported:21' })).toBe(shell)
})
