import type { TuiAgentConfigSource } from './tui-agent-config-types'

export const CFUSE_TUI_CONFIG = {
  detectCmd: 'cfuse',
  launchCmd: 'cfuse --cc --skip-update',
  expectedProcess: 'claude',
  promptInjectionMode: 'argv',
  argvPromptSeparator: '--',
  pasteNeedsTypedRequest: true,
  preflightTrust: 'claude',
  draftPasteReadySignal: 'claude-composer-prompt',
  workerStartReadsComposerMarker: true,
  ctrlEnterEncoding: 'csi-u'
} satisfies TuiAgentConfigSource
