import type { StructuredAgentLaunchPart } from '../runtime/agent-session/launch/structured-agent-launch-composition'
import type { ClaudeStructuredLaunch } from '../claude/structured/launch/claude-structured-launch-resolution'
import {
  directoryTranscriptImport,
  type StructuredAgentCliConversations
} from '../native-chat/conversation-adoption/structured-agent-cli-conversations'
import { parseClaudeResumeArgs } from '../claude/claude-cli-conversations'
import { resolveSessionFilePath } from '../native-chat/session-file-resolver'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { DirectoryAccountAgentDefinition } from '../native-chat/agent-session-wire/providers/structured-agent-definition'
import { CLAUDE_STRUCTURED_AGENT } from '../claude/structured/claude-structured-agent-definition'
import {
  resolveStructuredAgentCommand,
  type StructuredAgentCommandSettings
} from '../native-chat/agent-launch/structured-agent-command-resolution'

export const CFUSE_STRUCTURED_AGENT: DirectoryAccountAgentDefinition = {
  ...CLAUDE_STRUCTURED_AGENT,
  agent: 'cfuse',
  managedRuntime: undefined,
  usesOwnLogin: () => true
}

export function cfuseConfigDirectory(env: Readonly<Record<string, string | undefined>>): string {
  return (
    env.CFUSE_CC_CONFIG_DIR?.trim() ||
    join(env.HOME ?? env.USERPROFILE ?? homedir(), '.codefuse', 'engine', 'cc')
  )
}

export function resolveCfuseCommand(
  settings: StructuredAgentCommandSettings,
  options: Parameters<typeof resolveStructuredAgentCommand>[2] = {}
) {
  const resolved = resolveStructuredAgentCommand('cfuse', settings, options, { managedCopy: false })
  return { ...resolved, prefixArgs: ['--cc', '--skip-update', ...resolved.prefixArgs] }
}

export const CFUSE_CLI_CONVERSATIONS: StructuredAgentCliConversations = {
  transcriptImport: directoryTranscriptImport({
    conversationStore: ({ accountHomePath }) => join(accountHomePath, 'projects'),
    accountHomeCandidates: ({ selectedAccountHomePath }) => [
      selectedAccountHomePath,
      cfuseConfigDirectory(process.env)
    ],
    findTranscript: ({ providerSessionId, store, workspaceCwd, strictErrors }) =>
      resolveSessionFilePath('claude', providerSessionId, {
        claudeProjectsDir: store,
        cwd: workspaceCwd,
        strictErrors
      })
  }),
  sessionHistory: {
    rowAgents: ['claude'],
    rowSessionId: (link) => link.handle.nativeId,
    parseResumeArgs: parseClaudeResumeArgs
  }
}

// Older bundled CC engines need session and instruction fields as CLI flags as well as SDK options.
export function withCfuseSessionArguments(part: StructuredAgentLaunchPart<ClaudeStructuredLaunch>) {
  const { options } = part.launch
  const system = options.systemPrompt
  const append =
    typeof system === 'object' && system !== null && !Array.isArray(system) && 'append' in system
      ? system.append
      : undefined
  return {
    ...part,
    launch: {
      ...part.launch,
      prefixArgs: [
        ...(part.launch.prefixArgs ?? []),
        ...(options.resume
          ? ['--resume', options.resume]
          : options.sessionId
            ? ['--session-id', options.sessionId]
            : []),
        ...(append ? ['--append-system-prompt', append] : []),
        ...(options.settingSources ? ['--setting-sources', options.settingSources.join(',')] : []),
        ...(options.additionalDirectories ?? []).flatMap((directory) => ['--add-dir', directory]),
        ...(options.model ? ['--model', options.model] : []),
        ...(options.effort ? ['--effort', String(options.effort)] : []),
        ...(options.permissionMode ? ['--permission-mode', options.permissionMode] : []),
        ...(options.settings
          ? [
              '--settings',
              typeof options.settings === 'string'
                ? options.settings
                : JSON.stringify(options.settings)
            ]
          : []),
        ...(options.plugins ?? []).flatMap((plugin) => ['--plugin-dir', plugin.path])
      ]
    }
  }
}
