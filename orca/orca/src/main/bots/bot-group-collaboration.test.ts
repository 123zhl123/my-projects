import { defaultBotGroupManager } from './bot-group-default-manager'
import { codexJournalItem } from '../codex/structured/items/codex-structured-item-translation'
import { indexBotGroupJournal, botGroupRemoteKey } from '../../shared/bots/bot-group'
import { agentJournalSubmissionKey } from '../../shared/agent-session/journal/agent-session-journal-item-key'
import type { NativeChatBlock } from '../../shared/native-chat/native-chat-types'
import { botGroupTurnBody } from './bot-group-turn-body'
import { botMailOwner } from './bot-group-runtime'
import { remoteAsksFor } from './bot-group-remote-question'
import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync, utimesSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import SyncDatabase from '../sqlite/sync-database'
import { BotGroupStore } from './bot-group-store'
import { addBotGroupConsensus, updateBotGroupConsensus } from './bot-group-consensus'
import { readBotGroupTurnDetails, registerBotGroupTurnDocument } from './bot-group-turn-details'
import { botGroupTurnDocumentPaths } from '../../shared/bots/bot-group-turn-documents'
import { botGroupConsensusContext } from '../../shared/bots/bot-group-consensus'
import type { BotGroupRuntime } from './bot-group-runtime'
import type { BotGroup, BotGroupTurn } from '../../shared/bots/bot-group'
import type {
  AgentJournalItemBody,
  AgentJournalRenderItem
} from '../../shared/agent-session/journal/agent-session-journal-types'

const roots: string[] = []
const dbs: SyncDatabase[] = []
afterEach(() => {
  for (const db of dbs.splice(0)) {
    db.close()
  }
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'orca-chat-collaboration-'))
  roots.push(root)
  const db = new SyncDatabase(join(root, 'groups.sqlite'))
  dbs.push(db)
  const store = new BotGroupStore(db)
  const group: BotGroup = {
    id: 'room',
    name: '研发群',
    hostId: 'local',
    revision: 1,
    folder: 'room',
    folderWorkspaceId: 'room-home',
    createdAt: 1,
    members: [{ botId: 'developer', sessionId: 'bot-group-member-developer' }],
    replyMode: { kind: 'all' }
  }
  store.put(group)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: these APIs need only the real store and the two folder/catalog readers below.
  const groups = {
    store,
    changed: () => {},
    runtime: {
      getOrchestrationDb: () => ({ db }),
      bots: { list: () => [{ id: 'developer', folderWorkspaceId: 'developer-home' }] },
      listFolderWorkspaces: () => [{ id: 'developer-home', folderPath: root }]
    }
  } as unknown as BotGroupRuntime
  const turn: BotGroupTurn = {
    operationId: 'op-current',
    botId: 'developer',
    botName: '开发 Bot',
    avatar: null,
    agent: 'codex',
    sessionId: 'bot-group-member-developer',
    frozenItems: []
  }
  store.append({
    id: 'post',
    groupId: group.id,
    author: { kind: 'owner' },
    text: '编写报告',
    createdAt: Date.now() - 1000,
    turns: [turn]
  })
  return { root, db, store, group, groups, turn }
}

function item(body: AgentJournalItemBody, sequence = 1): AgentJournalRenderItem {
  return {
    itemId: `row-${sequence}`,
    revision: 1,
    sequence,
    observedAt: 1,
    body,
    turnScope: { kind: 'turn', turnItemId: 'current-turn' }
  }
}

it('keeps consensus through reopen and stale roster writes, and rejects stale edits and foreign sources', () => {
  const { db, group, groups, store } = setup()
  const { note } = addBotGroupConsensus(groups, {
    groupId: group.id,
    text: '先验收再发布',
    source: { operationId: 'op-current' }
  })
  store.put({ ...group, name: '改名后的群' })
  expect(new BotGroupStore(db).get(group.id).consensus).toEqual([note])
  const retired = updateBotGroupConsensus(groups, {
    groupId: group.id,
    id: note.id,
    updatedAt: note.updatedAt,
    retired: true
  }).note
  expect(JSON.parse(botGroupConsensusContext([retired]).split('\n')[1]!)).toEqual({
    active: [],
    retired: [{ id: note.id, text: '先验收再发布' }]
  })
  expect(() =>
    updateBotGroupConsensus(groups, {
      groupId: group.id,
      id: note.id,
      updatedAt: note.updatedAt,
      text: '覆盖'
    })
  ).toThrow('共识已更新')
  expect(() =>
    addBotGroupConsensus(groups, {
      groupId: group.id,
      text: '无效来源',
      source: { operationId: 'other-group-operation' }
    })
  ).toThrow('来源不属于')
  const restored = updateBotGroupConsensus(groups, {
    groupId: group.id,
    id: note.id,
    updatedAt: retired.updatedAt,
    retired: false,
    text: '通过独立验收后发布'
  }).note
  expect(new BotGroupStore(db).list()[0]?.consensus).toEqual([restored])
})

it('derives documents from real Codex patch shapes, excluding reads, failures, deletes, code and traversal', () => {
  const patch =
    '*** Begin Patch\n*** Add File: docs/验收说明.md\n+验收通过\n*** Update File: src/app.ts\n@@\n-before\n+after\n*** Delete File: old.md\n*** Add File: ../outside.md\n+bad\n*** End Patch'
  const rows = [
    item({ kind: 'tool-call', name: 'apply_patch', state: 'completed', input: patch }),
    item(
      {
        kind: 'tool-call',
        name: 'exec_command',
        state: 'completed',
        input: { cmd: 'cat previous.md' }
      },
      2
    ),
    item(
      {
        kind: 'tool-call',
        name: 'Write',
        state: 'failed',
        input: { file_path: 'failed.md', content: 'x' }
      },
      3
    ),
    item(
      {
        kind: 'tool-call',
        name: 'Write',
        state: 'completed',
        input: { file_path: '文档.docx', content: 'x' }
      },
      4
    )
  ]
  expect(botGroupTurnDocumentPaths(rows)).toEqual(['docs/验收说明.md', '文档.docx'])
})

it('registers actual shell documents only for their exact turn/session and resolves existing real file paths', async () => {
  const { root, store, group, groups, turn } = setup()
  const path = join(root, '本轮报告.md')
  writeFileSync(path, '实际通过 shell/python 生成的报告')
  const current = {
    groupId: group.id,
    operationId: turn.operationId,
    callerSessionId: turn.sessionId,
    path
  }
  await registerBotGroupTurnDocument(groups, current)
  await expect(
    registerBotGroupTurnDocument(groups, { ...current, callerSessionId: 'bot-group-member-other' })
  ).rejects.toThrow('当前 Bot')
  await expect(
    registerBotGroupTurnDocument(groups, { ...current, operationId: 'previous-operation' })
  ).rejects.toThrow('当前 Bot')
  const old = join(root, 'previous.md')
  writeFileSync(old, '前轮')
  utimesSync(old, 1, 1)
  await expect(registerBotGroupTurnDocument(groups, { ...current, path: old })).rejects.toThrow(
    '未在本轮'
  )
  const code = join(root, 'code.ts')
  writeFileSync(code, 'export {}')
  await expect(registerBotGroupTurnDocument(groups, { ...current, path: code })).rejects.toThrow(
    '文档必须'
  )
  const alias = join(root, 'fake.md')
  symlinkSync(code, alias)
  await expect(registerBotGroupTurnDocument(groups, { ...current, path: alias })).rejects.toThrow(
    '不是文档'
  )
  await expect(
    registerBotGroupTurnDocument(groups, { ...current, path: join(root, 'x', '..', 'previous.md') })
  ).rejects.toThrow()
  const details = await readBotGroupTurnDetails(groups, {
    groupId: group.id,
    operationId: turn.operationId
  })
  expect(details.documents).toEqual([{ name: '本轮报告.md', path }])
  expect(details.sessionId).toBe('bot-group-member-developer')
  expect(decodeURIComponent(details.viewId)).toContain('"sessionId":"bot-group-member-developer"')
  expect(store.message('post')?.turns[0]?.documents).toEqual([path])
  rmSync(path)
  expect(
    (await readBotGroupTurnDetails(groups, { groupId: group.id, operationId: turn.operationId }))
      .documents
  ).toEqual([])
})

it('uses current active/retired consensus in direct turns, peer-mail turns and remote requests', () => {
  const { groups, group, store, turn } = setup()
  const first = addBotGroupConsensus(groups, { groupId: group.id, text: '旧规则' }).note
  updateBotGroupConsensus(groups, {
    groupId: group.id,
    id: first.id,
    updatedAt: first.updatedAt,
    retired: true
  })
  addBotGroupConsensus(groups, { groupId: group.id, text: '新的验收规则' })
  const message = store.message('post')!
  const current = store.get(group.id)
  const direct = botGroupTurnBody({
    message,
    original: message,
    botName: turn.botName,
    roomName: current.name,
    context: '',
    operationId: turn.operationId,
    consensus: current.consensus
  })
  const body = {
    kind: 'message' as const,
    role: 'user' as const,
    blocks: [{ type: 'text' as const, text: '接续处理' }]
  }
  const mail = botMailOwner(groups.runtime).bodyForSend!({
    sessionId: turn.sessionId,
    operationId: turn.operationId,
    dispatchId: null,
    expectedRuntimeFence: 1,
    body,
    stillOwed: () => true
  })
  const remote = {
    environmentId: 'other-host',
    botId: 'remote-bot',
    chatSessionId: 'remote-chat',
    computer: '测试主机',
    joinedAfter: 0,
    name: '远端成员',
    avatar: null,
    agent: 'codex' as const
  }
  const asks = remoteAsksFor(
    { ...current, remoteMembers: [remote] },
    [botGroupRemoteKey(remote)],
    [],
    new Map(),
    { id: message.id, text: message.text },
    current.name
  )
  const text = (blocks: readonly NativeChatBlock[]): string =>
    blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n')
  for (const words of [text(direct.blocks), text(mail.blocks), [...asks!.bodies.values()][0]!]) {
    expect(words).toContain('"text":"新的验收规则"')
    expect(words).toContain('"retired":[{')
    expect(words).toContain('"text":"旧规则"')
  }
})

it('reads real Codex fileChange translations only from the selected operation window', () => {
  const change = codexJournalItem({
    type: 'fileChange',
    id: 'fc-current',
    status: 'completed',
    changes: [
      { path: '/w/current.md', kind: { type: 'add' }, diff: '本轮报告\n' },
      { path: '/w/source.ts', kind: { type: 'add' }, diff: 'export {}\n' },
      { path: '/w/deleted.md', kind: { type: 'delete' }, diff: '旧文档\n' }
    ]
  }).body!
  const previous = codexJournalItem({
    type: 'fileChange',
    id: 'fc-old',
    status: 'completed',
    changes: [{ path: '/w/previous.md', kind: { type: 'add' }, diff: '前轮\n' }]
  }).body!
  const rows = ['previous', 'current'].flatMap((operation, index) => {
    const turnId = `turn-${operation}`
    const prompt = agentJournalSubmissionKey(operation)
    return [
      {
        ...item({ kind: 'turn', turnId, userItemId: prompt, state: 'completed' }, index * 3),
        itemId: turnId,
        turnScope: { kind: 'thread' as const }
      },
      {
        ...item(
          { kind: 'message', role: 'user', blocks: [{ type: 'text', text: operation }] },
          index * 3 + 1
        ),
        itemId: prompt,
        turnScope: { kind: 'turn' as const, turnItemId: turnId }
      },
      {
        ...item(operation === 'current' ? change : previous, index * 3 + 2),
        turnScope: { kind: 'turn' as const, turnItemId: turnId }
      }
    ]
  })
  const read = indexBotGroupJournal({ items: rows, submissions: [] })
  expect(botGroupTurnDocumentPaths(read('current'))).toEqual(['/w/current.md'])
  expect(botGroupTurnDocumentPaths(read('previous'))).toEqual(['/w/previous.md'])
})

it('persists the named default manager without replacing an explicit choice or consensus', () => {
  const { group, store, db } = setup()
  const id = defaultBotGroupManager(group, [
    { id: 'developer', name: '项目管理员 Bot' },
    { id: 'other', name: '其他 Bot' }
  ])
  expect(id).toBe('developer')
  store.setDefaultManager(group.id, id!)
  const reopened = new BotGroupStore(db).get(group.id)
  expect(reopened.managerBotId).toBe('developer')
  expect(reopened.revision).toBe(2)
  store.put({ ...reopened, managerBotId: null })
  store.setDefaultManager(group.id, 'developer')
  expect(store.get(group.id).managerBotId).toBeNull()
  expect(defaultBotGroupManager(group, [{ id: 'other', name: '项目管理员 Bot' }])).toBeUndefined()
})
