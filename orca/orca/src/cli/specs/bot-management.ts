import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

const target = [...CLI_GLOBAL_FLAGS, 'bot']
const fileFlags = [...target, 'path']

export const BOT_MANAGEMENT_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['bot', 'show'],
    summary: 'Read a bot’s complete saved configuration',
    usage: 'orca bot show --bot <name|id> [--json]',
    allowedFlags: target
  },
  {
    path: ['bot', 'update'],
    summary: 'Patch bot configuration without replacing fields you did not provide',
    usage:
      'orca bot update --bot <name|id> [--config-file <path|->] [--name <name>] [--agent codex|cfuse|antigravity] [--permission-mode <mode>] [--json]',
    allowedFlags: [...target, 'config', 'config-file', 'name', 'agent', 'permission-mode'],
    notes: [
      'The JSON object is the updates object, not the whole bot record. All BotUpdate fields are supported: launch, paused, notifications, skillProjects, members/addMembers/removeMembers, connectors, lookAround, tidyUp, avatar and permissions. Unknown fields are refused.',
      'Only provided top-level fields are patched. For nested settings other than lookAround/tidyUp, read bot show first and preserve the values you need. null clears nullable overrides.'
    ]
  },
  ...(['pause', 'resume'] as const).map((action): CommandSpec => ({
    path: ['bot', action],
    summary: `${action === 'pause' ? 'Pause' : 'Resume'} a bot`,
    usage: `orca bot ${action} --bot <name|id> [--json]`,
    allowedFlags: target
  })),
  {
    path: ['bot', 'delete'],
    summary: 'Delete a bot; keep its home unless --delete-folder is set',
    usage: 'orca bot delete --bot <name|id> [--delete-folder] [--json]',
    allowedFlags: [...target, 'delete-folder'],
    booleanFlags: ['delete-folder'],
    destructive: true
  },
  {
    path: ['bot', 'start'],
    summary: 'Open the bot’s Home Chat after configuration',
    usage: 'orca bot start --bot <name|id> [--json]',
    allowedFlags: target
  },
  {
    path: ['bot', 'api'],
    summary: 'Call any bots.* RPC with normal runtime validation and permissions',
    usage: 'orca bot api --method <bots.method> [--params-file <path|->] [--json]',
    allowedFlags: [...CLI_GLOBAL_FLAGS, 'method', 'params', 'params-file'],
    notes: [
      'For advanced bot operations such as groups, connectors, memory history and chat search. Parameters are exactly the named RPC’s schema; unrelated RPC namespaces are refused.',
      'bots.groups.delete accepts {groupId, threadId?}: with threadId it deletes only that topic; without it the entire group is deleted. Owner-token local CLI is supported; other local CLI scopes are refused.'
    ]
  },
  {
    path: ['bot', 'files', 'list'],
    summary: 'List a directory inside a bot home',
    usage: 'orca bot files list --bot <name|id> [--path <relative-dir>] [--json]',
    allowedFlags: fileFlags
  },
  {
    path: ['bot', 'files', 'read'],
    summary: 'Read a bot text file and its disk signature',
    usage: 'orca bot files read --bot <name|id> --path <relative-file> [--json]',
    allowedFlags: fileFlags
  },
  {
    path: ['bot', 'files', 'write'],
    summary: 'Create or replace a bot text file; parent directories are created',
    usage:
      'orca bot files write --bot <name|id> --path <relative-file> --content-file <path|-> [--expected-signature <signature>] [--json]',
    allowedFlags: [...fileFlags, 'content', 'content-file', 'expected-signature'],
    notes: [
      'Use --expected-signature from files read to refuse an overwrite after another writer changed the file. An explicit empty content is allowed.',
      'MEMORY.md removals must use bot memory forget first, otherwise memory reconciliation may restore those facts.'
    ]
  },
  {
    path: ['bot', 'files', 'mkdir'],
    summary: 'Create directories inside a bot home',
    usage: 'orca bot files mkdir --bot <name|id> --path <relative-dir> [--json]',
    allowedFlags: fileFlags
  },
  {
    path: ['bot', 'files', 'rename'],
    summary: 'Move or rename a path inside a bot home',
    usage:
      'orca bot files rename --bot <name|id> --path <relative-path> --to <relative-path> [--json]',
    allowedFlags: [...fileFlags, 'to']
  },
  {
    path: ['bot', 'files', 'delete'],
    summary: 'Delete a file or directory inside a bot home',
    usage: 'orca bot files delete --bot <name|id> --path <relative-path> [--recursive] [--json]',
    allowedFlags: [...fileFlags, 'recursive'],
    booleanFlags: ['recursive'],
    destructive: true
  },
  {
    path: ['bot', 'skills', 'list'],
    summary: 'Inspect a bot’s own skills and linked-project skills',
    usage: 'orca bot skills list --bot <name|id> [--json]',
    allowedFlags: target
  },
  {
    path: ['bot', 'skills', 'install'],
    summary: 'Install bundled official skills into one bot’s home',
    usage: 'orca bot skills install --bot <name|id> --skill <name> [--skill <name>] [--json]',
    allowedFlags: [...target, 'skill'],
    repeatableFlags: ['skill'],
    notes: [
      'Copies this CLI build’s official skill stubs into skills/<name>/SKILL.md and creates the agent links. Reinstalling replaces that entrypoint; other skill files are kept. New chats load the changed skills.'
    ]
  },
  {
    path: ['bot', 'skills', 'remove'],
    summary: 'Remove one skill folder from a bot home',
    usage: 'orca bot skills remove --bot <name|id> --skill <name> [--json]',
    allowedFlags: [...target, 'skill'],
    destructive: true
  }
]
