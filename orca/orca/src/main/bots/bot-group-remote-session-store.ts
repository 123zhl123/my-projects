import { z } from 'zod'
import type Database from '../sqlite/sync-database'

const RemoteSession = z.object({
  sessionId: z.string(),
  peerFingerprint: z.string(),
  conversationId: z.string(),
  groupId: z.string(),
  threadId: z.string().optional(),
  botId: z.string()
})
const RemoteRequest = RemoteSession.extend({
  requestId: z.string(),
  createdAt: z.number(),
  documents: z.array(z.string())
})
export type RemoteGroupSession = z.infer<typeof RemoteSession>
export type RemoteGroupRequest = z.infer<typeof RemoteRequest>

export class BotGroupRemoteSessionStore {
  constructor(private readonly db: Database) {
    db.exec(`CREATE TABLE IF NOT EXISTS bot_remote_group_sessions (session_id TEXT PRIMARY KEY, record TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS bot_remote_group_requests (request_id TEXT PRIMARY KEY, session_id TEXT NOT NULL, record TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS bot_remote_group_requests_session ON bot_remote_group_requests(session_id);`)
  }
  session(id: string): RemoteGroupSession | null {
    const row = this.db
      .prepare('SELECT record FROM bot_remote_group_sessions WHERE session_id = ?')
      .get(id)
    return row ? RemoteSession.parse(JSON.parse(String(row.record))) : null
  }
  request(id: string): RemoteGroupRequest | null {
    const row = this.db
      .prepare('SELECT record FROM bot_remote_group_requests WHERE request_id = ?')
      .get(id)
    return row ? RemoteRequest.parse(JSON.parse(String(row.record))) : null
  }
  putSession(session: RemoteGroupSession): void {
    this.db
      .prepare(
        'INSERT INTO bot_remote_group_sessions(session_id, record) VALUES (?, ?) ON CONFLICT(session_id) DO UPDATE SET record = excluded.record'
      )
      .run(session.sessionId, JSON.stringify(session))
  }
  putRequest(request: RemoteGroupRequest): void {
    const previous = this.request(request.requestId)
    if (
      previous &&
      (previous.sessionId !== request.sessionId ||
        previous.peerFingerprint !== request.peerFingerprint ||
        previous.conversationId !== request.conversationId ||
        previous.groupId !== request.groupId ||
        previous.threadId !== request.threadId ||
        previous.botId !== request.botId)
    ) {
      throw new Error('远端群请求归属不能被另一个会话覆盖。')
    }
    this.db
      .prepare(
        'INSERT INTO bot_remote_group_requests(request_id, session_id, record) VALUES (?, ?, ?) ON CONFLICT(request_id) DO UPDATE SET record = excluded.record'
      )
      .run(request.requestId, request.sessionId, JSON.stringify(request))
  }
}
