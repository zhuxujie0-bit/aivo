import { getPool } from "@/lib/pg";

const GENERATED_ASSETS_SCHEMA_SQL = `
  CREATE EXTENSION IF NOT EXISTS pgcrypto;
  CREATE TABLE IF NOT EXISTS generated_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id TEXT,
    kind TEXT NOT NULL,
    provider TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    request_id TEXT,
    model TEXT,
    cost INT NOT NULL DEFAULT 0,
    charge_ref TEXT,
    charge_reason TEXT,
    prompt_preview TEXT,
    urls JSONB NOT NULL DEFAULT '[]'::jsonb,
    thumbnail_url TEXT,
    context TEXT,
    meta JSONB NOT NULL DEFAULT '{}'::jsonb,
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  ALTER TABLE generated_assets
    ADD COLUMN IF NOT EXISTS meta JSONB NOT NULL DEFAULT '{}'::jsonb;
  CREATE INDEX IF NOT EXISTS idx_generated_assets_user
    ON generated_assets (user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_generated_assets_pending
    ON generated_assets (status, provider, created_at);
`;

let migrationPromise: Promise<void> | null = null;

export async function ensureGeneratedAssetsSchema(): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  if (!migrationPromise) {
    migrationPromise = pool.query(GENERATED_ASSETS_SCHEMA_SQL).then(() => undefined);
  }
  try {
    await migrationPromise;
  } catch (error) {
    migrationPromise = null;
    console.error("[generated-assets-schema] migration failed:", error);
    throw error;
  }
}
