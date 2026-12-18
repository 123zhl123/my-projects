import { describe, expect, it } from 'vitest'
import { workbenchPrompt } from './branding'

describe('workbenchPrompt', () => {
  it('preserves command text, paths, URLs, protocol markers and employee IDs', () => {
    const original = [
      'Orca could not start. Restart Orca.',
      'orca worktree\norca-dev --help\n`orca-ide`',
      'skills get orca-cli\nskills install --skill orca-computer-use',
      '/Users/user/orca/workspaces https://orca.dev @orca/process-host ORCA_CLI_COMMAND',
      'orca_session_id:000123 [Orca: legacy envelope] WB001 000123'
    ].join('\n')
    expect(workbenchPrompt(original)).toBe(original)
  })
})
