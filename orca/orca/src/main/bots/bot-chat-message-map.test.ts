import { afterEach, describe, expect, it } from 'vitest'
import { isOrcaSessionId } from '../../shared/agent-session/identity/orca-session-address'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { readBotChatMessageMap } from './bot-chat-message-map'

let db: OrchestrationDb | undefined
afterEach(() => {
  db?.close()
  db = undefined
})

describe('readBotChatMessageMap session isolation', () => {
  it.each([
    [
      'effective launch agent',
      '{"agent":"claude","launch":{"requested":{"agent":"codex"},"effective":{"agent":"antigravity"}}}',
      'antigravity'
    ],
    ['requested launch agent', '{"launch":{"requested":{"agent":"cfuse"}}}', 'cfuse'],
    ['legacy start agent', '{"agent":"codex"}', 'codex'],
    ['missing agent', '{}', null],
    ['unrecognized legacy agent', '{"agent":"removed-engine"}', 'removed-engine'],
    ['malformed start options', '{broken', null]
  ])(
    'preserves %s across dispatch, status, question, reply and completion',
    async (_label, options, agent) => {
      db = new OrchestrationDb(':memory:')
      const chatId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
      if (!isOrcaSessionId(chatId)) {
        throw new Error('Expected a valid Orca session id')
      }
      const botHandle = `orca_session_id:${chatId}`
      const workerHandle = 'legacy-worker'
      const run = db.createRun({
        objective: 'Worker identity',
        coordinatorHandle: botHandle,
        coordinatorPaneKey: null,
        coordinatorOrcaSessionId: chatId
      })
      const task = db.createTask({ runId: run.id, taskTitle: '历史任务', spec: '任务说明' })
      const dispatch = db.createDispatchContext({
        taskId: task.id,
        assigneeHandle: workerHandle,
        creator: { kind: 'terminal', handle: botHandle, orcaSessionId: chatId },
        maxDepth: 4
      })
      db.db
        .prepare('INSERT INTO worker_dispatches (dispatch_id, start_options) VALUES (?, ?)')
        .run(dispatch.id, options)
      for (const type of ['status', 'question', 'worker_done'] as const) {
        db.insertMessage({
          id: `mail-${type}`,
          runId: run.id,
          from: workerHandle,
          to: botHandle,
          subject: type,
          body: '历史消息不含 agent',
          type,
          payload: JSON.stringify(
            type === 'status' ? { taskId: task.id } : { dispatchId: dispatch.id }
          )
        })
      }
      db.insertMessage({
        id: 'mail-reply',
        runId: run.id,
        from: botHandle,
        to: `dispatch:${dispatch.id}`,
        subject: '回复',
        body: '继续执行',
        type: 'status',
        threadId: 'mail-question',
        payload: JSON.stringify({ taskId: task.id })
      })
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: this read-only runtime supplies the same ports as the session isolation case below.
      const runtime = {
        bots: {
          list: () => [{ id: 'bot-dev', name: '研发 Bot', avatar: null, chatSessionId: chatId }]
        },
        ensureStructuredAgentSessionHost: async () => undefined,
        getOrchestrationDb: () => db!,
        getOrchestrationFleetAgentStatusSnapshot: () => [],
        getAgentStatusSnapshotFn: () => []
      } as unknown as OrcaRuntimeService
      const page = await readBotChatMessageMap(runtime, { botId: 'bot-dev', chatId })
      expect(page.transfers.map((entry) => entry.kind).sort()).toEqual([
        'dispatch',
        'question',
        'reply',
        'report',
        'status'
      ])
      for (const transfer of page.transfers) {
        const worker = transfer.from.kind === 'worker' ? transfer.from : transfer.to
        expect(worker).toMatchObject({ kind: 'worker', agent })
      }
    }
  )

  it('strictly isolates dispatches and orchestration messages between two chats of the same bot', async () => {
    db = new OrchestrationDb(':memory:')
    const chatA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    const chatB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    if (!isOrcaSessionId(chatA) || !isOrcaSessionId(chatB)) {
      throw new Error('Expected valid Orca session ids')
    }
    const runA = db.createRun({
      objective: 'Chat A work',
      coordinatorHandle: `orca_session_id:${chatA}`,
      coordinatorPaneKey: null,
      coordinatorOrcaSessionId: chatA
    })
    const runB = db.createRun({
      objective: 'Chat B work',
      coordinatorHandle: `orca_session_id:${chatB}`,
      coordinatorPaneKey: null,
      coordinatorOrcaSessionId: chatB
    })
    const taskA = db.createTask({
      runId: runA.id,
      taskTitle: '会话A专属任务',
      spec: '仅属于会话 A 的任务 spec'
    })
    const taskB = db.createTask({
      runId: runB.id,
      taskTitle: '会话B专属任务',
      spec: '会话 B 的隐私任务 SECRET_B'
    })
    const dispatchA = db.createDispatchContext({
      taskId: taskA.id,
      assigneeHandle: 'orca_session_id:worker-a',
      creator: { kind: 'terminal', handle: `orca_session_id:${chatA}`, orcaSessionId: chatA },
      maxDepth: 4
    })
    const dispatchB = db.createDispatchContext({
      taskId: taskB.id,
      assigneeHandle: 'orca_session_id:worker-b',
      creator: { kind: 'terminal', handle: `orca_session_id:${chatB}`, orcaSessionId: chatB },
      maxDepth: 4
    })

    db.insertMessage({
      id: 'msg-a-done',
      runId: runA.id,
      from: 'orca_session_id:worker-a',
      to: `orca_session_id:${chatA}`,
      subject: '会话A完成',
      body: '会话 A worker 已完成交付',
      type: 'worker_done',
      payload: JSON.stringify({ dispatchId: dispatchA.id, outcome: 'succeeded' })
    })
    db.insertMessage({
      id: 'msg-b-done',
      runId: runB.id,
      from: 'orca_session_id:worker-b',
      to: `orca_session_id:${chatB}`,
      subject: '会话B完成',
      body: 'SECRET_B_REPORT_MUST_NOT_LEAK',
      type: 'worker_done',
      payload: JSON.stringify({ dispatchId: dispatchB.id, outcome: 'succeeded' })
    })

    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: readBotChatMessageMap only reads bots.list, ensureStructuredAgentSessionHost, and getOrchestrationDb.
    const runtime = {
      bots: {
        list: () => [
          {
            id: 'bot-dev',
            name: 'orca研发 Bot',
            avatar: 'mascot:A1',
            chatSessionId: chatA
          }
        ]
      },
      ensureStructuredAgentSessionHost: async () => undefined,
      getOrchestrationDb: () => db!,
      getOrchestrationFleetAgentStatusSnapshot: () => [],
      getAgentStatusSnapshotFn: () => []
    } as unknown as OrcaRuntimeService

    const pageA = await readBotChatMessageMap(runtime, { botId: 'bot-dev', chatId: chatA })
    const pageB = await readBotChatMessageMap(runtime, { botId: 'bot-dev', chatId: chatB })

    const textA = pageA.transfers.map((t) => `${t.subject ?? ''} ${t.text}`).join('\n')
    const textB = pageB.transfers.map((t) => `${t.subject ?? ''} ${t.text}`).join('\n')

    expect(textA).toContain('会话A专属任务')
    expect(textA).toContain('会话 A worker 已完成交付')
    expect(textA).not.toContain('SECRET_B')
    expect(textA).not.toContain('会话B专属任务')

    expect(textB).toContain('会话B专属任务')
    expect(textB).toContain('SECRET_B_REPORT_MUST_NOT_LEAK')
    expect(textB).not.toContain('会话A专属任务')
    expect(textB).not.toContain('会话 A worker 已完成交付')
  })
})
