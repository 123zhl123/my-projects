export const MATTER_COLLECTION_SCHEMA_SQL = `PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS collection_config (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS collection_messages (
        profile TEXT NOT NULL, message_key TEXT NOT NULL, payload TEXT NOT NULL,
        processed INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL,
        PRIMARY KEY(profile,message_key));
      CREATE TABLE IF NOT EXISTS collection_matters (
        profile TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL,
        PRIMARY KEY(profile,id));
      CREATE TABLE IF NOT EXISTS collection_message_retries (
        profile TEXT NOT NULL, message_key TEXT NOT NULL, attempts INTEGER NOT NULL,
        retry_at INTEGER NOT NULL, last_error TEXT NOT NULL,
        PRIMARY KEY(profile,message_key));
      CREATE TABLE IF NOT EXISTS collection_analysis_versions (profile TEXT PRIMARY KEY, version INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS collection_conversation_time ON collection_messages(profile,json_extract(payload,'$.conversationId'),sent_at);`
