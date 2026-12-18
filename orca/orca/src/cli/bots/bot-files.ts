import { posix } from 'node:path'
import { LOCAL_EXECUTION_HOST_ID } from '../../shared/execution-host/execution-host'
import type { RuntimeFileReadResult } from '../../shared/file-content/runtime-file-read'
import {
  assertFileWriteApplied,
  type FileWriteResult
} from '../../shared/file-write/file-write-disk-precondition'
import { getDiskBaselineSignature } from '../../shared/file-write/disk-baseline-signature'
import { readTextOrFileFlag } from '../arguments/command-body-input'
import { getOptionalStringFlag, getRequiredStringFlag } from '../arguments/flags'
import type { CommandHandler, HandlerContext } from '../dispatch/dispatch'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import { selectedBot } from './bot-management'

// Bot homes live on the selected runtime itself, never in a nested SSH workspace.
export const BOT_FILE_MUTATION = { expectedExecutionHostId: LOCAL_EXECUTION_HOST_ID }

export function botRelativePath(value: string): string {
  if (
    !value ||
    value.includes('\\') ||
    value.includes('\0') ||
    value.startsWith('/') ||
    /^[A-Za-z]:/.test(value) ||
    value.split('/').includes('..')
  ) {
    throw new RuntimeClientError(
      'invalid_argument',
      'Use a relative path inside the bot home, without .. or backslashes'
    )
  }
  return posix.normalize(value)
}

export async function botFileTarget(context: HandlerContext) {
  const bot = await selectedBot(context)
  return { bot, worktree: `folder:${bot.folderWorkspaceId}` }
}

export async function ensureBotDirectory(context: HandlerContext, worktree: string, path: string) {
  botRelativePath(path)
  let relativePath = ''
  for (const part of path.split('/').filter((entry) => entry && entry !== '.')) {
    relativePath = relativePath ? `${relativePath}/${part}` : part
    try {
      await context.client.call('files.createDirNoClobber', {
        worktree,
        relativePath,
        ...BOT_FILE_MUTATION
      })
    } catch (error) {
      const existing = await context.client.call<{ isDirectory: boolean }>('files.stat', {
        worktree,
        relativePath
      })
      if (!existing.result.isDirectory) {
        throw error
      }
    }
  }
}

export async function writeBotFile(
  context: HandlerContext,
  worktree: string,
  relativePath: string,
  content: string
) {
  botRelativePath(relativePath)
  const parent = posix.dirname(relativePath)
  if (parent !== '.') {
    await ensureBotDirectory(context, worktree, parent)
  }
  const expectedSignature = getOptionalStringFlag(context.flags, 'expected-signature')
  const result = await context.client.call<FileWriteResult>(
    expectedSignature ? 'files.writeIfUnchanged' : 'files.write',
    {
      worktree,
      relativePath,
      content,
      ...BOT_FILE_MUTATION,
      ...(expectedSignature
        ? { diskPrecondition: { expectedSignature, requireLosslessUtf8: true } }
        : {})
    }
  )
  assertFileWriteApplied(result.result)
  return result
}

export const BOT_FILE_HANDLERS: Record<string, CommandHandler> = {
  'bot files list': async (context) => {
    const { worktree } = await botFileTarget(context)
    const relativePath = botRelativePath(getOptionalStringFlag(context.flags, 'path') ?? '.')
    const result = await context.client.call('files.readDir', {
      worktree,
      relativePath: relativePath === '.' ? '' : relativePath
    })
    printResult(result, context.json, (value) => JSON.stringify(value, null, 2))
  },
  'bot files read': async (context) => {
    const { worktree } = await botFileTarget(context)
    const relativePath = botRelativePath(getRequiredStringFlag(context.flags, 'path'))
    const response = await context.client.call<RuntimeFileReadResult>('files.read', {
      worktree,
      relativePath
    })
    const result = {
      ...response,
      result: {
        ...response.result,
        ...(!response.result.truncated
          ? { signature: getDiskBaselineSignature(response.result.content) }
          : {})
      }
    }
    printResult(
      result,
      context.json,
      (value) =>
        value.content +
        (value.truncated ? '\n[truncated: use the file viewer for the full file]' : '')
    )
  },
  'bot files write': async (context) => {
    const content = await readTextOrFileFlag(context.flags, context.cwd, 'content', true)
    const { worktree } = await botFileTarget(context)
    const path = botRelativePath(getRequiredStringFlag(context.flags, 'path'))
    const result = await writeBotFile(context, worktree, path, content!)
    printResult(result, context.json, () => `Wrote ${path}.`)
  },
  'bot files mkdir': async (context) => {
    const { worktree } = await botFileTarget(context)
    const relativePath = botRelativePath(getRequiredStringFlag(context.flags, 'path'))
    if (relativePath === '.') {
      throw new RuntimeClientError('invalid_argument', 'The bot home already exists')
    }
    await ensureBotDirectory(context, worktree, relativePath)
    const result = await context.client.call('files.stat', { worktree, relativePath })
    printResult(result, context.json, () => `Created ${relativePath}.`)
  },
  'bot files rename': async (context) => {
    const { worktree } = await botFileTarget(context)
    const oldRelativePath = botRelativePath(getRequiredStringFlag(context.flags, 'path'))
    const newRelativePath = botRelativePath(getRequiredStringFlag(context.flags, 'to'))
    if ([oldRelativePath, newRelativePath].some((path) => posix.normalize(path) === '.')) {
      throw new RuntimeClientError(
        'invalid_argument',
        'The bot home itself cannot be renamed through bot files'
      )
    }
    const result = await context.client.call('files.rename', {
      worktree,
      oldRelativePath,
      newRelativePath,
      ...BOT_FILE_MUTATION
    })
    printResult(result, context.json, () => 'Renamed.')
  },
  'bot files delete': async (context) => {
    const { worktree } = await botFileTarget(context)
    const relativePath = botRelativePath(getRequiredStringFlag(context.flags, 'path'))
    if (posix.normalize(relativePath) === '.') {
      throw new RuntimeClientError(
        'invalid_argument',
        'Use bot delete --delete-folder to remove the bot home'
      )
    }
    const result = await context.client.call('files.delete', {
      worktree,
      relativePath,
      recursive: context.flags.has('recursive'),
      ...BOT_FILE_MUTATION
    })
    printResult(result, context.json, () => `Deleted ${relativePath}.`)
  }
}
