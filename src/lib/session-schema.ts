import { getPool } from "@/lib/pg";

const SINGLE_DEVICE_SESSION_SCHEMA = `
  ALTER TABLE users ADD COLUMN IF NOT EXISTS active_session_id TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS active_session_issued_at TIMESTAMPTZ;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS active_session_user_agent TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS active_session_ip TEXT;

  CREATE TABLE IF NOT EXISTS access_sessions (
    account_key               TEXT        PRIMARY KEY,
    active_session_id         TEXT        NOT NULL,
    active_session_issued_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    active_session_user_agent TEXT,
    active_session_ip         TEXT
  );
`;

let migrationPromise: Promise<void> | null = null;

export async function ensureSingleDeviceSessionSchema(): Promise<void> {
  const pool = getPool();
  if (!pool) {
    console.warn("[session-schema] DATABASE_URL is not configured; session schema was not applied");
    return;
  }

  if (!migrationPromise) {
    migrationPromise = pool.query(SINGLE_DEVICE_SESSION_SCHEMA).then(() => undefined);
  }

  try {
    await migrationPromise;
  } catch (err) {
    migrationPromise = null;
    console.error(
      "[session-schema] migration failed:",
      err instanceof Error ? err.message : String(err),
    );
    throw err;
  }
}
