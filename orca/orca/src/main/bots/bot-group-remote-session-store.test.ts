import { deliverRemoteAsks } from './bot-group-remote'
import { BotGroupRuntime } from './bot-group-runtime'
import {
  ORCHESTRATION_PEER_MAIL_RUNTIME_CAPABILITY,
  ORCHESTRATION_PEER_BOT_MAIL_RUNTIME_CAPABILITY
} from '../../shared/orchestration/orchestration-runtime-capabilities'
import { expect, it } from 'vitest'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { BotGroupRemoteSessionStore } from './bot-group-remote-session-store'
import { requireRemoteGroupRequest } from './bot-group-remote-sessions'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'

it('keeps immutable request ownership and refuses another pairing, topic, Bot or Home Chat', () => {
  const db = new OrchestrationDb(':memory:')
  try {
    const store = new BotGroupRemoteSessionStore(db.db)
    const session = {
      sessionId: `bot-remote-group-${'a'.repeat(40)}`,
      peerFingerprint: 'pair-a',
      conversationId: 'peerconv_123456789abc',
      groupId: 'group-a',
      threadId: 'topic-a',
      botId: 'bot-a'
    }
    const request = { ...session, requestId: 'msg_123456789abc', createdAt: 1000, documents: [] }
    store.putSession(session)
    store.putRequest(request)
    store.putRequest({ ...request, documents: ['/w/report.md'] })
    expect(new BotGroupRemoteSessionStore(db.db).request(request.requestId)?.documents).toEqual([
      '/w/report.md'
    ])
    for (const change of [
      { sessionId: 'other-session' },
      { groupId: 'other-group' },
      { threadId: 'other-topic' },
      { peerFingerprint: 'other-pair' },
      { botId: 'other-bot' }
    ]) {
      expect(() => store.putRequest({ ...request, ...change })).toThrow('归属不能')
    }
    db.insertPeerMailMessage({
      conversationId: session.conversationId,
      peerFingerprint: session.peerFingerprint,
      remoteParty: null,
      message: {
        id: request.requestId,
        from: 'group-a',
        to: `orca_session_id:${session.sessionId}`,
        subject: 'group request',
        body: 'report',
        type: 'question'
      }
    })
    db.db
      .prepare(
        'INSERT INTO bot_requests(message_id, root_key, to_bot_id, purpose, depth, record) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(request.requestId, 'request-root', session.botId, 'question', 1, '{}')
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the ownership reader uses only this real orchestration database.
    const runtime = { getOrchestrationDb: () => db } as unknown as OrcaRuntimeService
    const input = {
      conversationId: session.conversationId,
      requestId: request.requestId,
      botId: session.botId
    }
    expect(requireRemoteGroupRequest(runtime, session.peerFingerprint, input).sessionId).toBe(
      session.sessionId
    )
    expect(() => requireRemoteGroupRequest(runtime, 'pair-b', input)).toThrow()
    expect(() =>
      requireRemoteGroupRequest(runtime, session.peerFingerprint, { ...input, botId: 'bot-b' })
    ).toThrow()
    db.db
      .prepare('UPDATE messages SET to_handle = ? WHERE id = ?')
      .run('orca_session_id:home-chat', request.requestId)
    expect(() => requireRemoteGroupRequest(runtime, session.peerFingerprint, input)).toThrow(
      '实际投递'
    )
  } finally {
    db.close()
  }
})

it('preserves legacy mail while persisting that an old peer has no independent group-session capability', async () => {
  const db = new OrchestrationDb(':memory:')
  const calls: { method: string; params?: Record<string, unknown> }[] = []
  try {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: remote delivery uses only this database, pairing transport and change notification.
    const runtime = {
      getOrchestrationDb: () => db,
      readMachineName: () => 'Source A',
      notifyBotGroupsChanged: () => {},
      ensureOrchestrationPeerMailRelay: () => {},
      resolveOrchestrationWorkerServer: async () => ({
        environmentId: 'peer-b',
        name: 'Old B',
        peerFingerprint: 'pair-b',
        pairingRevision: 1
      }),
      callOrchestrationWorkerServer: async (
        _environment: string,
        method: string,
        params?: Record<string, unknown>
      ) => {
        calls.push({ method, params })
        if (method === 'status.get') {
          return {
            capabilities: [
              ORCHESTRATION_PEER_MAIL_RUNTIME_CAPABILITY,
              ORCHESTRATION_PEER_BOT_MAIL_RUNTIME_CAPABILITY
            ]
          }
        }
        if (method === 'orchestration.peerMailDeliver') {
          return {}
        }
        throw new Error('Unsupported on old peer')
      }
    } as unknown as OrcaRuntimeService
    const groups = new BotGroupRuntime(runtime)
    const member = {
      environmentId: 'peer-b',
      botId: 'remote-bot',
      chatSessionId: 'legacy-home',
      computer: 'Old B',
      joinedAfter: 0,
      name: 'Remote Bot',
      avatar: null,
      agent: 'codex' as const
    }
    groups.store.put({
      id: 'group-a',
      name: 'Group A',
      hostId: 'local',
      revision: 1,
      folder: 'a',
      folderWorkspaceId: 'a-home',
      createdAt: 1,
      members: [],
      remoteMembers: [member],
      replyMode: { kind: 'all' }
    })
    const message = groups.store.append({
      id: 'post-a',
      groupId: 'group-a',
      author: { kind: 'owner' },
      text: '@Remote Bot report',
      createdAt: 2,
      turns: [],
      remoteAsks: [{ ...member, requestId: 'msg_123456789abc', state: 'sending' }]
    })
    await deliverRemoteAsks(groups, message, new Map([['msg_123456789abc', 'request words']]))
    const saved = groups.store.message(message.id)!.remoteAsks![0]!
    expect(saved.state).toBe('sent')
    expect(saved.collaboration).toBe('unsupported')
    expect(saved.remoteSession).toBeUndefined()
    expect(
      calls.find((call) => call.method === 'orchestration.peerMailDeliver')?.params?.chat
    ).toBe('legacy-home')
    expect(calls.some((call) => call.method === 'bots.groups.prepareRemoteSession')).toBe(false)
  } finally {
    db.close()
  }
})
