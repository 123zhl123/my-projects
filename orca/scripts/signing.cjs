const { execFileSync } = require('node:child_process')

const DEFAULT_LOCAL_SIGNING_IDENTITY = 'CodexWorkbench Local Signing'

function parseCodeSigningIdentities(output) {
  const identities = []
  const pattern = /^\s*\d+\)\s+([0-9A-Fa-f]{40})\s+"([^"]+)"(?:\s+\(([^)]+)\))?\s*$/gm
  let match
  while ((match = pattern.exec(output)) !== null) {
    identities.push({
      hash: match[1].toUpperCase(),
      name: match[2],
      status: match[3] ?? null
    })
  }
  return identities
}

function listInstalledMacSigningIdentities({ keychainFile, validOnly = true } = {}) {
  if (process.platform !== 'darwin') {
    return []
  }
  const args = ['find-identity', ...(validOnly ? ['-v'] : []), '-p', 'codesigning']
  if (keychainFile) {
    args.push(keychainFile)
  }
  try {
    const output = execFileSync('/usr/bin/security', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    })
    return parseCodeSigningIdentities(output)
  } catch {
    return []
  }
}

function selectPreferredIdentity(identities, preferredName = DEFAULT_LOCAL_SIGNING_IDENTITY) {
  const valid = identities.filter((item) => !item.status)
  const selectors = [
    (item) => item.name === preferredName,
    (item) => item.name.includes('Developer ID Application:'),
    (item) => item.name.includes('Apple Distribution:'),
    (item) => item.name.includes('Apple Development:')
  ]
  for (const matches of selectors) {
    const found = valid.find(matches)
    if (found) {
      return found
    }
  }
  return null
}

function resolveMacSigningIdentity({
  env = process.env,
  keychainFile,
  preferredName = DEFAULT_LOCAL_SIGNING_IDENTITY,
  allowAdhoc = true
} = {}) {
  if (process.platform !== 'darwin') {
    return { identity: null, hash: null, name: null, source: 'non-darwin', isAdhoc: false }
  }

  const explicit =
    env.CODEX_WORKBENCH_SIGN_IDENTITY?.trim() ||
    env.CSC_NAME?.trim() ||
    ''
  if (explicit && explicit !== 'auto') {
    if (explicit === '-') {
      return { identity: '-', hash: null, name: '-', source: 'env-adhoc', isAdhoc: true }
    }
    const installed = listInstalledMacSigningIdentities({ keychainFile, validOnly: true })
    const matched = installed.find(
      (item) =>
        item.hash.toLowerCase() === explicit.toLowerCase() ||
        item.name === explicit
    )
    return {
      identity: matched ? matched.hash : explicit,
      hash: matched ? matched.hash : null,
      name: matched ? matched.name : explicit,
      source: 'env',
      isAdhoc: false
    }
  }

  const installed = listInstalledMacSigningIdentities({ keychainFile, validOnly: true })
  const preferred = selectPreferredIdentity(installed, preferredName)
  if (preferred) {
    return {
      identity: preferred.hash,
      hash: preferred.hash,
      name: preferred.name,
      source: preferred.name === preferredName ? 'local-self-signed' : 'keychain-auto',
      isAdhoc: false
    }
  }

  if (allowAdhoc) {
    return {
      identity: '-',
      hash: null,
      name: '-',
      source: 'adhoc-fallback',
      isAdhoc: true
    }
  }
  return { identity: null, hash: null, name: null, source: 'none', isAdhoc: false }
}

module.exports = {
  DEFAULT_LOCAL_SIGNING_IDENTITY,
  listInstalledMacSigningIdentities,
  parseCodeSigningIdentities,
  resolveMacSigningIdentity,
  selectPreferredIdentity
}
