export const WORKBENCH_NAME = 'Orca'
export const WORKBENCH_CLI = 'orca'
export const WORKBENCH_CLI_SKILL_NAME = 'orca-cli'
export const WORKBENCH_BUNDLE_ID = 'local.codex.expression-client'

/** Product copy is authored at its source; user content and protocol fields pass through unchanged. */
export function workbenchPrompt(text: string): string {
  return text
}

export function workbenchCatalog(catalog: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(catalog).map(([key, value]) => [
      key,
      typeof value === 'string'
        ? workbenchPrompt(value)
        : value && typeof value === 'object' && !Array.isArray(value)
          ? workbenchCatalog(value as Record<string, unknown>)
          : value
    ])
  )
}
