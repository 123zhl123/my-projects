import { describe, expect, it } from 'vitest'
import type { AgentJournalRenderItem } from '../agent-session/journal/agent-session-journal-types'
import {
  buildBotChatMessageMap,
  type BotChatMessageMapDispatch,
  type BotChatMessageMapMail
} from './bot-chat-message-map'
import { messageMapRounds } from './message-map-rounds'

const BOT = {
  botId: 'bot-dev',
  botName: 'orca研发 Bot',
  avatar: 'mascot:A1'
}

const CHAT_ID = '11111111-1111-4111-8111-111111111111'
const BOT_HANDLE = `orca_session_id:${CHAT_ID}`

function humanMessageItem(
  seq: number,
  itemId: string,
  text: string,
  observedAt: number
): AgentJournalRenderItem {
  return {
    itemId,
    revision: 1,
    sequence: seq,
    sequenceIndex: 0,
    observedAt,
    body: {
      kind: 'message',
      role: 'user',
      blocks: [{ type: 'text', text }]
    }
  }
}

function mailNoticeItem(
  seq: number,
  itemId: string,
  messageIds: string[],
  observedAt: number
): AgentJournalRenderItem {
  return {
    itemId,
    revision: 1,
    sequence: seq,
    sequenceIndex: 0,
    observedAt,
    body: {
      kind: 'message',
      role: 'user',
      blocks: [{ type: 'text', text: '[orchestration mail]' }],
      from: {
        kind: 'agent',
        senders: [],
        orchestration: {
          message: 'mail-notice',
          mailbox: BOT_HANDLE,
          dispatchId: null,
          messages: messageIds.map((messageId) => ({
            messageId,
            runId: 'run-1',
            from: 'dispatch:ctx_1'
          }))
        }
      }
    }
  }
}

function agentStartItem(
  seq: number,
  dispatchId: string,
  task: string,
  observedAt: number,
  turnItemId?: string
): AgentJournalRenderItem {
  return {
    itemId: `agent-start:${dispatchId}`,
    revision: 1,
    sequence: seq,
    sequenceIndex: 0,
    observedAt,
    ...(turnItemId ? { turnScope: { kind: 'turn' as const, turnItemId } } : {}),
    body: {
      kind: 'agent-start',
      dispatchId,
      task,
      worker: {
        party: {
          address: `dispatch:${dispatchId}`,
          terminalHandle: null,
          orcaSessionId: null
        },
        name: dispatchId
      }
    }
  }
}

function assistantMessageItem(
  seq: number,
  itemId: string,
  text: string,
  observedAt: number,
  turnItemId?: string
): AgentJournalRenderItem {
  return {
    itemId,
    revision: 1,
    sequence: seq,
    sequenceIndex: 0,
    observedAt,
    ...(turnItemId ? { turnScope: { kind: 'turn' as const, turnItemId } } : {}),
    body: {
      kind: 'message',
      role: 'assistant',
      blocks: [{ type: 'text', text }],
      completedAt: observedAt
    }
  }
}

function turnItem(
  seq: number,
  turnId: string,
  userItemId: string,
  startedAt: number,
  completedAt: number
): AgentJournalRenderItem {
  return {
    itemId: turnId,
    revision: 1,
    sequence: seq,
    sequenceIndex: 0,
    observedAt: startedAt,
    body: {
      kind: 'turn',
      turnId,
      state: 'completed',
      userItemId,
      startedAt,
      completedAt
    }
  }
}

function makeDispatch(
  overrides: Partial<BotChatMessageMapDispatch> & { dispatchId: string; title: string }
): BotChatMessageMapDispatch {
  return {
    taskId: `task_${overrides.dispatchId}`,
    runId: 'run-1',
    spec: `执行任务：${overrides.title}`,
    status: 'completed',
    liveState: 'completed',
    lastFailure: null,
    result: null,
    agent: 'codex',
    createdAt: 10_000,
    dispatchedAt: 10_000,
    completedAt: 20_000,
    followUpOfDispatchId: null,
    retryOfDispatchId: null,
    workerHandles: [`dispatch:${overrides.dispatchId}`],
    ...overrides
  }
}

function makeMail(
  overrides: Partial<BotChatMessageMapMail> & {
    id: string
    fromHandle: string
    toHandle: string
    body: string
  }
): BotChatMessageMapMail {
  return {
    runId: 'run-1',
    subject: '',
    type: 'worker_done',
    threadId: null,
    payload: null,
    sequence: 1,
    createdAt: 15_000,
    senderPaneKey: null,
    ...overrides
  }
}

describe('buildBotChatMessageMap', () => {
  it('excludes ordinary 我 ↔ Bot chitchat and 我 ↔ Worker direct chat while keeping full 4-step loop', () => {
    const page = buildBotChatMessageMap({
      bot: BOT,
      chatId: CHAT_ID,
      chatTitle: '你能干什么',
      botHandles: [BOT_HANDLE, CHAT_ID],
      botPaneKeys: [`agent-session:${CHAT_ID}`],
      botRunIds: ['run-1'],
      dispatches: [
        makeDispatch({
          dispatchId: 'ctx_1',
          title: '整理邮箱事项',
          spec: '请整理邮箱中的 45 条存量事项',
          createdAt: 20_000,
          dispatchedAt: 20_500,
          completedAt: 30_000,
          workerHandles: ['dispatch:ctx_1', 'orca_session_id:worker-1']
        })
      ],
      messages: [
        // Real Worker -> Bot completion report
        makeMail({
          id: 'msg-done-1',
          fromHandle: 'orca_session_id:worker-1',
          toHandle: BOT_HANDLE,
          subject: '整理完成',
          body: '已产出 reorg-plan.json 并校验通过',
          type: 'worker_done',
          payload: JSON.stringify({ dispatchId: 'ctx_1', outcome: 'succeeded' }),
          sequence: 1,
          createdAt: 30_000
        }),
        // Noise: direct chat or unrelated party message (neither Bot handle)
        makeMail({
          id: 'msg-direct-worker',
          fromHandle: 'owner:direct',
          toHandle: 'orca_session_id:worker-1',
          subject: '闲聊',
          body: 'USER_DIRECT_WORKER_CHAT_MUST_NOT_APPEAR',
          type: 'status',
          sequence: 2,
          createdAt: 25_000
        }),
        makeMail({
          id: 'msg-worker-direct-reply',
          fromHandle: 'orca_session_id:worker-1',
          toHandle: 'owner:direct',
          subject: '回复闲聊',
          body: 'WORKER_DIRECT_REPLY_MUST_NOT_APPEAR',
          type: 'status',
          sequence: 3,
          createdAt: 26_000
        })
      ],
      journal: {
        items: [
          // Turn 1: ordinary chitchat -> MUST BE EXCLUDED
          humanMessageItem(1, 'u-chat-1', '你能干什么？', 5_000),
          turnItem(2, 't-chat-1', 'u-chat-1', 5_000, 6_000),
          assistantMessageItem(3, 'a-chat-1', '我可以帮你派发 worker 处理研发任务。', 6_000, 't-chat-1'),
          // Turn 2: real dispatch trigger -> INCLUDED (我 → Bot + Bot → Worker, NOT Bot ack)
          humanMessageItem(4, 'u-dispatch-1', '请你派一个 worker 整理邮箱存量事项', 20_000),
          turnItem(5, 't-dispatch-1', 'u-dispatch-1', 20_000, 21_000),
          agentStartItem(6, 'ctx_1', '请整理邮箱中的 45 条存量事项', 20_500, 't-dispatch-1'),
          assistantMessageItem(7, 'a-ack-1', '好的，已派出 worker。', 21_000, 't-dispatch-1'),
          // Turn 3: chitchat while worker is running -> MUST BE EXCLUDED
          humanMessageItem(8, 'u-chat-2', '今天天气真不错', 24_000),
          turnItem(9, 't-chat-2', 'u-chat-2', 24_000, 25_000),
          assistantMessageItem(10, 'a-chat-2', '是的，很适合写代码！', 25_000, 't-chat-2'),
          // Turn 4: Bot woken by Worker -> Bot report -> INCLUDED as Bot → 我 closing node
          mailNoticeItem(11, 'u-mail-1', ['msg-done-1'], 31_000),
          turnItem(12, 't-report-1', 'u-mail-1', 31_000, 32_000),
          assistantMessageItem(13, 'a-report-1', '邮箱整理已完成，已生成可审阅方案。', 32_000, 't-report-1')
        ],
        submissions: []
      }
    })

    const allText = page.transfers.map((transfer) => transfer.text).join('\n')
    expect(allText).not.toContain('你能干什么')
    expect(allText).not.toContain('今天天气真不错')
    expect(allText).not.toContain('好的，已派出 worker')
    expect(allText).not.toContain('USER_DIRECT_WORKER_CHAT_MUST_NOT_APPEAR')
    expect(allText).not.toContain('WORKER_DIRECT_REPLY_MUST_NOT_APPEAR')

    expect(
      page.transfers.map((transfer) => [transfer.from.kind, transfer.to.kind, transfer.badge])
    ).toEqual([
      ['owner', 'bot', '触发指令'],
      ['bot', 'worker', '派发任务'],
      ['worker', 'bot', '汇报完成'],
      ['bot', 'owner', '结果汇报']
    ])

    const rounds = messageMapRounds(page.transfers)
    expect(rounds).toHaveLength(1)
    expect(rounds[0]?.question?.text).toBe('请你派一个 worker 整理邮箱存量事项')
    expect(rounds[0]?.rows.map((row) => [row.transfer.from.kind, row.transfer.to.kind, row.depth])).toEqual([
      ['owner', 'bot', 0],
      ['bot', 'worker', 1],
      ['worker', 'bot', 2],
      ['bot', 'owner', 3]
    ])
  })

  it('fans out a single owner message to multiple parallel workers and attaches combined summary cleanly', () => {
    const page = buildBotChatMessageMap({
      bot: BOT,
      chatId: CHAT_ID,
      chatTitle: '主聊天',
      botHandles: [BOT_HANDLE],
      botPaneKeys: [],
      botRunIds: ['run-1'],
      dispatches: [
        makeDispatch({
          dispatchId: 'ctx_a',
          title: '前端改造',
          spec: '实现顶层标签栏',
          createdAt: 10_100,
          dispatchedAt: 10_100,
          completedAt: 20_000
        }),
        makeDispatch({
          dispatchId: 'ctx_b',
          title: '单测补齐',
          spec: '补充消息地图单测',
          createdAt: 10_200,
          dispatchedAt: 10_200,
          completedAt: 21_000
        })
      ],
      messages: [
        makeMail({
          id: 'done-a',
          fromHandle: 'dispatch:ctx_a',
          toHandle: BOT_HANDLE,
          body: '前端改造完成',
          payload: JSON.stringify({ dispatchId: 'ctx_a', outcome: 'succeeded' }),
          sequence: 1,
          createdAt: 20_000
        }),
        makeMail({
          id: 'done-b',
          fromHandle: 'dispatch:ctx_b',
          toHandle: BOT_HANDLE,
          body: '单测全部通过',
          payload: JSON.stringify({ dispatchId: 'ctx_b', outcome: 'succeeded' }),
          sequence: 2,
          createdAt: 21_000
        })
      ],
      journal: {
        items: [
          humanMessageItem(1, 'u-parallel', '并行派两个 worker 分别做前端改造和单测', 10_000),
          turnItem(2, 't-parallel', 'u-parallel', 10_000, 11_000),
          agentStartItem(3, 'ctx_a', '实现顶层标签栏', 10_100, 't-parallel'),
          agentStartItem(4, 'ctx_b', '补充消息地图单测', 10_200, 't-parallel'),
          mailNoticeItem(5, 'u-summary', ['done-a', 'done-b'], 22_000),
          turnItem(6, 't-summary', 'u-summary', 22_000, 23_000),
          assistantMessageItem(7, 'a-summary', '两个并行任务已全部完成并验证通过。', 23_000, 't-summary')
        ],
        submissions: []
      }
    })

    const rounds = messageMapRounds(page.transfers)
    expect(rounds).toHaveLength(1)
    expect(rounds[0]?.rows.map((row) => [row.transfer.id, row.depth, row.transfer.badge])).toEqual([
      ['owner:u-parallel', 0, '触发指令'],
      ['dispatch:ctx_a', 1, '派发任务'],
      ['mail:done-a', 2, '汇报完成'],
      ['dispatch:ctx_b', 1, '派发任务'],
      ['mail:done-b', 2, '汇报完成'],
      ['report:t-summary', 1, '汇总汇报']
    ])
  })

  it('groups multi-round follow-ups to an existing worker cleanly without pulling in chitchat', () => {
    const page = buildBotChatMessageMap({
      bot: BOT,
      chatId: CHAT_ID,
      chatTitle: '主聊天',
      botHandles: [BOT_HANDLE],
      botPaneKeys: [],
      botRunIds: ['run-1'],
      dispatches: [
        makeDispatch({
          dispatchId: 'ctx_1',
          title: '修复登录问题',
          spec: '排查并修复登录态丢失',
          createdAt: 10_000,
          dispatchedAt: 10_100,
          completedAt: 20_000
        }),
        makeDispatch({
          dispatchId: 'ctx_2',
          title: '补充登录回归测试',
          spec: '在原 worker 上补充回归单测',
          followUpOfDispatchId: 'ctx_1',
          createdAt: 40_000,
          dispatchedAt: 40_100,
          completedAt: 50_000
        })
      ],
      messages: [
        makeMail({
          id: 'done-1',
          fromHandle: 'dispatch:ctx_1',
          toHandle: BOT_HANDLE,
          body: '登录态问题已修复',
          payload: JSON.stringify({ dispatchId: 'ctx_1', outcome: 'succeeded' }),
          sequence: 1,
          createdAt: 20_000
        }),
        makeMail({
          id: 'done-2',
          fromHandle: 'dispatch:ctx_2',
          toHandle: BOT_HANDLE,
          body: '回归单测已补充并通过',
          payload: JSON.stringify({ dispatchId: 'ctx_2', outcome: 'succeeded' }),
          sequence: 2,
          createdAt: 50_000
        })
      ],
      journal: {
        items: [
          humanMessageItem(1, 'u-r1', '派 worker 修一下登录问题', 10_000),
          turnItem(2, 't-r1', 'u-r1', 10_000, 11_000),
          agentStartItem(3, 'ctx_1', '排查并修复登录态丢失', 10_100, 't-r1'),
          mailNoticeItem(4, 'u-m1', ['done-1'], 21_000),
          turnItem(5, 't-m1', 'u-m1', 21_000, 22_000),
          assistantMessageItem(6, 'a-m1', '第一轮修复已完成。', 22_000, 't-m1'),
          // Chitchat between round 1 and round 2
          humanMessageItem(7, 'u-idle', '顺便问下现在几点了', 30_000),
          turnItem(8, 't-idle', 'u-idle', 30_000, 31_000),
          assistantMessageItem(9, 'a-idle', '现在是下午三点。', 31_000, 't-idle'),
          // Round 2 follow-up
          humanMessageItem(10, 'u-r2', '让刚才的 worker 再补个回归单测', 40_000),
          turnItem(11, 't-r2', 'u-r2', 40_000, 41_000),
          agentStartItem(12, 'ctx_2', '在原 worker 上补充回归单测', 40_100, 't-r2'),
          mailNoticeItem(13, 'u-m2', ['done-2'], 51_000),
          turnItem(14, 't-m2', 'u-m2', 51_000, 52_000),
          assistantMessageItem(15, 'a-m2', '回归单测已补充完成。', 52_000, 't-m2')
        ],
        submissions: []
      }
    })

    const rounds = messageMapRounds(page.transfers)
    expect(rounds).toHaveLength(2)
    expect(rounds.map((round) => round.question?.text)).toEqual([
      '派 worker 修一下登录问题',
      '让刚才的 worker 再补个回归单测'
    ])
    expect(rounds[1]?.rows.find((row) => row.transfer.id === 'dispatch:ctx_2')?.transfer.badge).toBe(
      '追加指令'
    )
    // Both rounds resolve to the same logical workerId (ctx_1) and point jump target to latest dispatch (ctx_2).
    const firstWorker = rounds[0]?.rows.find((row) => row.transfer.id === 'dispatch:ctx_1')?.transfer.to
    const secondWorker = rounds[1]?.rows.find((row) => row.transfer.id === 'dispatch:ctx_2')?.transfer.to
    expect(firstWorker?.kind === 'worker' && firstWorker.workerId).toBe('ctx_1')
    expect(secondWorker?.kind === 'worker' && secondWorker.workerId).toBe('ctx_1')
    expect(firstWorker?.kind === 'worker' && firstWorker.dispatchId).toBe('ctx_2')
  })

  it('shows running workers immediately with live status before any Worker → Bot reply arrives', () => {
    const page = buildBotChatMessageMap({
      bot: BOT,
      chatId: CHAT_ID,
      chatTitle: '主聊天',
      botHandles: [BOT_HANDLE],
      botPaneKeys: [],
      botRunIds: ['run-1'],
      dispatches: [
        makeDispatch({
          dispatchId: 'ctx_live',
          title: '后台索引构建',
          spec: '重建全量搜索索引',
          status: 'dispatched',
          liveState: 'running',
          completedAt: null,
          createdAt: 10_000,
          dispatchedAt: 10_200
        })
      ],
      messages: [],
      journal: {
        items: [
          humanMessageItem(1, 'u-live', '帮我派一个 worker 重建搜索索引', 10_000),
          turnItem(2, 't-live', 'u-live', 10_000, 10_500),
          agentStartItem(3, 'ctx_live', '重建全量搜索索引', 10_200, 't-live')
        ],
        submissions: []
      }
    })

    expect(page.transfers).toHaveLength(2)
    expect(page.transfers[0]?.from.kind).toBe('owner')
    expect(page.transfers[1]).toMatchObject({
      id: 'dispatch:ctx_live',
      kind: 'dispatch',
      status: 'running',
      badge: '派发任务'
    })
  })

  it('handles steering orchestration send to a running worker as a new follow-up round', () => {
    const page = buildBotChatMessageMap({
      bot: BOT,
      chatId: CHAT_ID,
      chatTitle: '主聊天',
      botHandles: [BOT_HANDLE],
      botPaneKeys: [],
      botRunIds: ['run-1'],
      dispatches: [
        makeDispatch({
          dispatchId: 'ctx_steer',
          title: '性能优化',
          spec: '分析渲染瓶颈',
          status: 'dispatched',
          liveState: 'running',
          completedAt: null,
          createdAt: 10_000,
          dispatchedAt: 10_100
        })
      ],
      messages: [
        makeMail({
          id: 'steer-1',
          fromHandle: BOT_HANDLE,
          toHandle: 'dispatch:ctx_steer',
          subject: '追加范围',
          body: '顺便检查内存占用',
          type: 'status',
          sequence: 1,
          createdAt: 25_200
        })
      ],
      journal: {
        items: [
          humanMessageItem(1, 'u-init', '派 worker 分析渲染瓶颈', 10_000),
          turnItem(2, 't-init', 'u-init', 10_000, 10_500),
          agentStartItem(3, 'ctx_steer', '分析渲染瓶颈', 10_100, 't-init'),
          humanMessageItem(4, 'u-steer', '让它顺便检查一下内存占用', 25_000),
          turnItem(5, 't-steer', 'u-steer', 25_000, 26_000)
        ],
        submissions: []
      }
    })

    const rounds = messageMapRounds(page.transfers)
    expect(rounds).toHaveLength(2)
    expect(rounds[1]?.question?.text).toBe('让它顺便检查一下内存占用')
    expect(rounds[1]?.rows.map((row) => [row.transfer.id, row.transfer.badge])).toEqual([
      ['owner:u-steer', '触发指令'],
      ['mail:steer-1', '追加指令']
    ])
  })

  it('returns empty transfers when no workers have been dispatched in this session', () => {
    const page = buildBotChatMessageMap({
      bot: BOT,
      chatId: CHAT_ID,
      chatTitle: '主聊天',
      botHandles: [BOT_HANDLE],
      botPaneKeys: [],
      botRunIds: [],
      dispatches: [],
      messages: [],
      journal: {
        items: [
          humanMessageItem(1, 'u-1', '你好', 1_000),
          turnItem(2, 't-1', 'u-1', 1_000, 2_000),
          assistantMessageItem(3, 'a-1', '你好！', 2_000, 't-1')
        ],
        submissions: []
      }
    })

    expect(page.transfers).toEqual([])
  })
})
