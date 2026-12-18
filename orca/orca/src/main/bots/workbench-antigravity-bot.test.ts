import { lstatSync, mkdirSync, mkdtempSync, readlinkSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeTestStores, createStore, testState } from '../persistence/persistence-test-harness'
import type { Store } from '../persistence/loading-store/store'
import { RuntimeProjectGroupController } from '../runtime/repositories/runtime-project-group-controller'
import { BotCreate, BotSessionStart, BotUpdate } from '../../shared/rpc-contract/bots-params'
import {
  WORKBENCH_BOT_AGENT_MESSAGE,
  WorkbenchBotAgent
} from '../../shared/bots/workbench-bot-agent'
import { newChatPermissionMode } from '../../shared/agent-launch/permissions/agent-chat-permission-mode'
import { supportedStructuredSeedOptions } from '../runtime/agent-session/installation/structured-agent-runtime-metadata'
import { ANTIGRAVITY_LAUNCH_SPEC } from '../antigravity/antigravity-acp-launch-spec'
import { antigravityListedFamilySelection } from '../acp/acp-dialects/antigravity-dialect'
import { deliverAntigravityInstructions } from '../acp/launch/acp-instructions'
import { BotController } from './bot-controller'
import { BOT_CREATE_METHOD } from '../runtime/rpc/methods/bots-create'
import type { RpcContext } from '../runtime/rpc/core'
import { botHomeFolder, botsRootFolder, localBotHomeFilesystem } from './bot-home'
import { botOwnSkillsView, linkBotOwnSkills } from './bot-own-skills'

const osHome = vi.hoisted(() => ({ dir: '' }))
vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  homedir: () => osHome.dir
}))
vi.mock('electron', () => ({ app: { getPath: () => testState.dir } }))
vi.mock('../ssh/config/ssh-config-parser', () => ({
  loadUserSshConfig: vi.fn(() => []),
  sshConfigHostsToTargets: vi.fn(() => [])
}))
vi.mock('../telemetry/client', () => ({ track: vi.fn() }))

describe('Antigravity bot engine support', () => {
  let store: Store
  let bots: BotController

  beforeEach(() => {
    testState.dir = mkdtempSync(join(tmpdir(), 'orca-agy-bot-profile-'))
    osHome.dir = mkdtempSync(join(tmpdir(), 'orca-agy-bot-home-'))
    store = createStore()
    const projectGroups = new RuntimeProjectGroupController({
      getStore: () => store,
      resolveRepo: vi.fn(),
      notifyReposChanged: vi.fn(),
      resolveFolderConnectionId: () => null,
      teardownFolderWorkspacePtys: vi.fn(async () => undefined),
      acquireFileWatcherRemoval: vi.fn(async () => ({ finish: async () => undefined })),
      cleanupRemovedFolderWorkspaceState: vi.fn(),
      emitWorktreeLifecycle: vi.fn()
    })
    bots = new BotController({
      getStore: () => store,
      notifyBotsWritten: vi.fn(),
      createFolderWorkspace: async (input) =>
        (await projectGroups.createFolderWorkspace(input)).folderWorkspace,
      deleteFolderWorkspace: vi.fn(async () => undefined),
      deleteBotAutomations: vi.fn(async () => undefined),
      leaveBotGroups: vi.fn(async () => {}),
      botsRoot: () => botsRootFolder(),
      slackIconsRoot: () => join(testState.dir, 'bot-slack-icons'),
      filesystem: localBotHomeFilesystem,
      forgetBot: vi.fn()
    })
  })

  afterEach(async () => {
    await closeTestStores()
    rmSync(testState.dir, { recursive: true, force: true })
    rmSync(osHome.dir, { recursive: true, force: true })
  })

  it('validates codex, cfuse, and antigravity across RPC schemas and rejects unsupported engines', () => {
    for (const agent of ['codex', 'cfuse', 'antigravity'] as const) {
      expect(WorkbenchBotAgent.parse(agent)).toBe(agent)
    }
    const invalid = WorkbenchBotAgent.safeParse('claude')
    expect(invalid.success).toBe(false)
    if (!invalid.success) {
      expect(invalid.error.issues[0]?.message).toBe(WORKBENCH_BOT_AGENT_MESSAGE)
    }

    const pmCreate = BotCreate.parse({
      name: '项目管理 Bot',
      agent: 'antigravity',
      permissionMode: 'full-access',
      launch: { model: 'gemini-4-neon', options: { effort: 'high' } },
      startChat: false
    })
    expect(pmCreate.agent).toBe('antigravity')
    expect(pmCreate.permissionMode).toBe('full-access')
    expect(pmCreate.launch).toEqual({ model: 'gemini-4-neon', options: { effort: 'high' } })

    const designUpdate = BotUpdate.parse({
      botId: 'bot-1',
      updates: {
        agent: 'antigravity',
        permissionMode: 'full-access',
        launch: { model: 'claude-opus-5-5', options: { effort: 'medium' } }
      }
    })
    expect(designUpdate.updates.agent).toBe('antigravity')
    expect(
      BotSessionStart.parse({ botId: 'bot-1', agent: 'antigravity' }).agent
    ).toBe('antigravity')
  })

  it('creates and updates antigravity bots in BotController while preserving employee member ids', async () => {
    const pmBot = await bots.create({
      name: '项目管理 Bot',
      agent: 'antigravity',
      permissionMode: 'full-access',
      launch: { model: 'gemini-4-neon', options: { effort: 'high' } },
      startChat: false
    })
    expect(pmBot.agent).toBe('antigravity')
    expect(pmBot.permissionMode).toBe('full-access')
    expect(pmBot.launch).toEqual({ model: 'gemini-4-neon', options: { effort: 'high' } })

    const members = [
      { id: '123456', name: 'numeric' },
      { id: 'WB123456', name: 'wb' },
      { id: '001234', name: 'leading-zero' }
    ]
    const updated = await bots.update(pmBot.id, {
      agent: 'antigravity',
      launch: { model: 'claude-opus-5-5', options: { effort: 'medium' } },
      members
    })
    expect(updated.agent).toBe('antigravity')
    expect(updated.launch).toEqual({ model: 'claude-opus-5-5', options: { effort: 'medium' } })
    expect(updated.members.map((member) => member.id)).toEqual(['123456', 'WB123456', '001234'])

    await expect(
      bots.create({ name: 'Rejected', agent: 'claude' as unknown as 'codex' })
    ).rejects.toThrow(WORKBENCH_BOT_AGENT_MESSAGE)
    await expect(
      bots.update(pmBot.id, { agent: 'claude' as unknown as 'codex' })
    ).rejects.toThrow(WORKBENCH_BOT_AGENT_MESSAGE)

    const rpcCreated = await BOT_CREATE_METHOD.handler(
      BotCreate.parse({
        name: '前端设计 Bot',
        agent: 'antigravity',
        permissionMode: 'full-access',
        launch: { model: 'claude-opus-5-5', options: { effort: 'medium' } },
        startChat: false
      }),
      { runtime: { bots } } as unknown as RpcContext
    )
    expect(rpcCreated.bot.agent).toBe('antigravity')
    expect(rpcCreated.bot.permissionMode).toBe('full-access')
    expect(rpcCreated.bot.launch).toEqual({ model: 'claude-opus-5-5', options: { effort: 'medium' } })
  })

  it('wires full-access launch flags, preamble append, model/effort selection, and .agents/skills links', async () => {
    expect(newChatPermissionMode('antigravity', 'full-access')).toBe('full-access')
    expect(ANTIGRAVITY_LAUNCH_SPEC.args({ fullAccess: true, pluginDirs: [] })).toEqual([
      'acp',
      '--dangerously-skip-permissions'
    ])
    expect(ANTIGRAVITY_LAUNCH_SPEC.args({ fullAccess: false, pluginDirs: [] })).toEqual(['acp'])

    expect(
      supportedStructuredSeedOptions('antigravity', { model: 'gemini-4-neon', effort: 'high' })
    ).toEqual({ model: 'gemini-4-neon', effort: 'high' })
    expect(
      supportedStructuredSeedOptions('antigravity', { model: 'claude-opus-5-5', effort: 'medium' })
    ).toEqual({ model: 'claude-opus-5-5', effort: 'medium' })

    const listed = [
      {
        id: 'gemini-4-neon',
        label: 'Gemini 4 Neon',
        efforts: [
          { value: 'low', label: 'Low' },
          { value: 'medium', label: 'Medium' },
          { value: 'high', label: 'High' }
        ]
      },
      {
        id: 'claude-opus-5-5',
        label: 'Claude Opus 5.5',
        efforts: [
          { value: 'low', label: 'Low' },
          { value: 'medium', label: 'Medium' },
          { value: 'high', label: 'High' }
        ]
      }
    ]
    expect(antigravityListedFamilySelection({ model: 'gemini-4-neon-high' }, listed)).toEqual({
      model: 'gemini-4-neon',
      effort: 'high'
    })
    expect(antigravityListedFamilySelection({ model: 'claude-opus-5-5-medium' }, listed)).toEqual({
      model: 'claude-opus-5-5',
      effort: 'medium'
    })

    const bot = await bots.create({
      name: '项目管理 Bot',
      agent: 'antigravity',
      permissionMode: 'full-access',
      launch: { model: 'gemini-4-neon', options: { effort: 'high' } },
      startChat: false
    })
    const home = botHomeFolder(bot, botsRootFolder())
    const delivered = await deliverAntigravityInstructions.launch({
      text: 'Bot SOUL + MEMORY + Group Context',
      cwd: home,
      env: {},
      file: async () => join(home, 'unused.md'),
      folder: async () => home,
      emptyFolder: async () => home,
      version: '1.5.20'
    })
    expect(delivered?.sessionMeta).toEqual({
      antigravity: { systemPrompt: { append: 'Bot SOUL + MEMORY + Group Context' } }
    })
    expect(delivered?.sessionMetaOnReopen).toBe(true)

    const skillDir = join(home, 'skills', 'status-brief')
    mkdirSync(skillDir, { recursive: true })
    writeFileSync(
      join(skillDir, 'SKILL.md'),
      '---\nname: status-brief\ndescription: Project status brief\n---\nUse this skill.\n'
    )
    await linkBotOwnSkills(home)
    const agentsLink = join(home, '.agents', 'skills', 'status-brief')
    expect(lstatSync(agentsLink).isSymbolicLink()).toBe(true)
    expect(readlinkSync(agentsLink)).toContain(join('skills', 'status-brief'))
    const view = await botOwnSkillsView(home)
    expect(view.skills).toEqual([
      expect.objectContaining({
        name: 'status-brief',
        loadedBy: expect.arrayContaining(['agents', 'claude'])
      })
    ])
  })
})
