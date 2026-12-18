export function selectWorkbenchMacosKeychain(
  override: string | undefined,
  signature: string
): 'mock' | 'system' {
  const mode = override?.trim() || 'auto'
  if (mode === 'mock' || mode === 'system') {
    return mode
  }
  if (mode !== 'auto') {
    throw new Error('CODEX_WORKBENCH_KEYCHAIN must be auto, mock, or system')
  }
  return /^Identifier=local\.codex\.expression-client$/m.test(signature) &&
    /^TeamIdentifier=not set$/m.test(signature)
    ? 'mock'
    : 'system'
}
