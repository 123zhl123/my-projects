import { getRequiredStringFlag, getRepeatedStringFlag } from '../arguments/flags'
import type { CommandHandler } from '../dispatch/dispatch'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import { BOT_FILE_MUTATION, botFileTarget, botRelativePath, writeBotFile } from './bot-files'

export const BOT_SKILL_HANDLERS: Record<string, CommandHandler> = {
  'bot skills list': async (context) => {
    const { bot } = await botFileTarget(context)
    const result = await context.client.call('bots.skillProjects.scan', {
      botId: bot.id,
      repoIds: bot.skillProjects ?? []
    })
    printResult(result, context.json, (value) => JSON.stringify(value, null, 2))
  },
  'bot skills install': async (context) => {
    const names = [...new Set(getRepeatedStringFlag(context.flags, 'skill'))]
    if (!names.length) {
      throw new RuntimeClientError('invalid_argument', 'Missing --skill')
    }
    const { BUNDLED_SKILL_SOURCES } =
      await import('../../main/skills/bundled-skill-install/bundled-skill-installation.js')
    const skills = names.map((name) => {
      const skill = BUNDLED_SKILL_SOURCES.find((entry) => entry.name === name)
      if (!skill) {
        throw new RuntimeClientError('invalid_argument', `Unknown bundled skill: ${name}`)
      }
      return skill
    })
    const { bot, worktree } = await botFileTarget(context)
    for (const skill of skills) {
      await writeBotFile(context, worktree, `skills/${skill.name}/SKILL.md`, skill.text)
    }
    const result = await context.client.call('bots.update', {
      botId: bot.id,
      updates: { agent: bot.agent }
    })
    printResult(
      { ...result, result: { botId: bot.id, installed: names } },
      context.json,
      () => `Installed: ${names.join(', ')}. Start a new chat to load the skills.`
    )
  },
  'bot skills remove': async (context) => {
    const name = getRequiredStringFlag(context.flags, 'skill')
    if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) {
      throw new RuntimeClientError('invalid_argument', 'Invalid skill name')
    }
    const { worktree } = await botFileTarget(context)
    const result = await context.client.call('files.delete', {
      worktree,
      relativePath: botRelativePath(`skills/${name}`),
      recursive: true,
      ...BOT_FILE_MUTATION
    })
    printResult(result, context.json, () => `Removed ${name}. Start a new chat to refresh skills.`)
  }
}
