import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const BOT_GROUP_COLLABORATION_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['bot', 'group', 'document', 'add'],
    summary: 'Register a document written by shell in this Bot group turn',
    usage:
      'orca bot group document add --group <id> --operation <id> --path <absolute-file> [--session <id>] [--json]',
    allowedFlags: [...CLI_GLOBAL_FLAGS, 'group', 'operation', 'path', 'session'],
    notes: [
      'Run from the group Bot session after a shell write. The host verifies the exact turn/session, document extension, file existence and modification time. Reading an old file cannot register it.'
    ]
  },
  {
    path: ['bot', 'group', 'consensus', 'list'],
    summary: 'Read current and retired group consensus with edit versions',
    usage: 'orca bot group consensus list --group <id> [--json]',
    allowedFlags: [...CLI_GLOBAL_FLAGS, 'group']
  },
  {
    path: ['bot', 'group', 'consensus', 'add'],
    summary: 'Record owner-confirmed group consensus',
    usage: 'orca bot group consensus add --group <id> --text <text> [--operation <id>] [--json]',
    allowedFlags: [...CLI_GLOBAL_FLAGS, 'group', 'text', 'operation'],
    notes: [
      'Optional --operation records the source Bot turn in this group. Active consensus is sent to local and remote group members in subsequent group turns.'
    ]
  },
  {
    path: ['bot', 'group', 'consensus', 'update'],
    summary: 'Edit, retire or reactivate group consensus using its current version',
    usage:
      'orca bot group consensus update --group <id> --id <id> --version <updatedAt> [--text <text>] [--state active|retired] [--json]',
    allowedFlags: [...CLI_GLOBAL_FLAGS, 'group', 'id', 'version', 'text', 'state']
  },
  {
    path: ['bot', 'group', 'turn'],
    summary: 'Read one Bot turn’s document files and exact group session location',
    usage: 'orca bot group turn --group <id> --operation <id> [--json]',
    allowedFlags: [...CLI_GLOBAL_FLAGS, 'group', 'operation'],
    notes: [
      'Returns sessionId, viewId and existing document files changed in that operation only. For a remote member, --operation takes its requestId; the result includes hostId, environmentId, pairingRevision and the remote workspace. Code files and unrelated turns are excluded. Shell writes without structured file-change evidence cannot be inferred.'
    ]
  },
  {
    path: ['bot', 'group', 'manager'],
    summary: 'Assign the project manager Bot; matching group members default to 项目管理员 Bot',
    usage: 'orca bot group manager --group <id> --bot <name|id|none> [--json]',
    allowedFlags: [...CLI_GLOBAL_FLAGS, 'group', 'bot']
  }
]
