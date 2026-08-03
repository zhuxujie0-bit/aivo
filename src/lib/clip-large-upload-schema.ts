import { getPool } from "@/lib/pg";

const CLIP_LARGE_UPLOAD_SCHEMA_SQL = `
  CREATE EXTENSION IF NOT EXISTS pgcrypto;

  CREATE TABLE IF NOT EXISTS clip_uploads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id TEXT NOT NULL,
    state TEXT NOT NULL CONSTRAINT clip_uploads_state_check
      CHECK (state IN ('uploading','importing','completing','ready','failed','cancelled','expired')),
    object_key TEXT NOT NULL UNIQUE,
    multipart_upload_id TEXT,
    original_name TEXT NOT NULL,
    content_type TEXT NOT NULL,
    expected_bytes BIGINT NOT NULL CHECK (expected_bytes > 0 AND expected_bytes <= 10737418240),
    received_bytes BIGINT NOT NULL DEFAULT 0 CHECK (received_bytes >= 0),
    fingerprint TEXT,
    source_url TEXT,
    completed_parts JSONB NOT NULL DEFAULT '[]'::jsonb,
    progress INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
    phase TEXT NOT NULL DEFAULT 'uploading',
    message TEXT NOT NULL DEFAULT '',
    error TEXT,
    lease_id UUID,
    lease_expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '24 hours'
  );

  DO $$
  BEGIN
    PERFORM pg_advisory_xact_lock(hashtext('clip_uploads_state_check_v2'));
    IF EXISTS (
      SELECT 1
        FROM pg_constraint
       WHERE conrelid = 'clip_uploads'::regclass
         AND conname = 'clip_uploads_state_check'
         AND pg_get_constraintdef(oid) NOT LIKE '%completing%'
    ) THEN
      ALTER TABLE clip_uploads DROP CONSTRAINT clip_uploads_state_check;
    END IF;
    IF NOT EXISTS (
      SELECT 1
        FROM pg_constraint
       WHERE conrelid = 'clip_uploads'::regclass
         AND conname = 'clip_uploads_state_check'
    ) THEN
      ALTER TABLE clip_uploads
        ADD CONSTRAINT clip_uploads_state_check
        CHECK (state IN ('uploading','importing','completing','ready','failed','cancelled','expired'));
    END IF;
  END $$;

  CREATE INDEX IF NOT EXISTS idx_clip_uploads_user_state_updated
    ON clip_uploads (user_id, state, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_clip_uploads_lease
    ON clip_uploads (state, lease_expires_at, created_at);

  CREATE TABLE IF NOT EXISTS clip_large_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id UUID NOT NULL REFERENCES generated_assets(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('queued','running','completed','failed','cancelled')),
    mode TEXT NOT NULL CHECK (mode IN ('single','multi')),
    upload_ids JSONB NOT NULL,
    requested_clip_count INTEGER NOT NULL CHECK (requested_clip_count BETWEEN 1 AND 10),
    duration_type TEXT NOT NULL,
    aspect_ratio TEXT NOT NULL,
    title TEXT,
    prompt TEXT,
    captions BOOLEAN,
    progress INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
    phase TEXT NOT NULL DEFAULT 'queued',
    message TEXT NOT NULL DEFAULT '任务已提交，等待处理',
    result JSONB NOT NULL DEFAULT '[]'::jsonb,
    error TEXT,
    lease_id UUID,
    lease_expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE INDEX IF NOT EXISTS idx_clip_large_jobs_user_updated
    ON clip_large_jobs (user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_clip_large_jobs_worker
    ON clip_large_jobs (state, lease_expires_at, created_at);
`;

let migrationPromise: Promise<void> | null = null;

export async function ensureClipLargeUploadSchema(): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  if (!migrationPromise) {
    migrationPromise = pool.query(CLIP_LARGE_UPLOAD_SCHEMA_SQL).then(() => undefined);
  }
  try {
    await migrationPromise;
  } catch (error) {
    migrationPromise = null;
    console.error("[clip-large-upload-schema] migration failed:", error);
    throw error;
  }
}
