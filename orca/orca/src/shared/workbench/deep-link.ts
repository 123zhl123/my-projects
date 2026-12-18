/** Keep upstream links readable while the workbench owns its own OS URL scheme. */
export function canonicalWorkbenchLink(value: string): string {
  return value.trim().replace(/^codex-workbench:/i, 'orca:')
}
