import { getPool } from "@/lib/pg";

export const PUBLIC_MEDIA_SCHEMA_SQL = `
  CREATE EXTENSION IF NOT EXISTS pgcrypto;

  CREATE TABLE IF NOT EXISTS api_clients (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug           VARCHAR(80) NOT NULL UNIQUE,
    display_name   VARCHAR(160) NOT NULL,
    principal_type VARCHAR(16),
    principal_id   TEXT,
    revoked_at     TIMESTAMPTZ,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_api_clients_principal_type
      CHECK (principal_type IS NULL OR principal_type IN ('user', 'access'))
  );

  ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS principal_type VARCHAR(16);
  ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS principal_id TEXT;

  CREATE UNIQUE INDEX IF NOT EXISTS uq_api_clients_principal
    ON api_clients(principal_type, principal_id)
    WHERE principal_type IS NOT NULL AND principal_id IS NOT NULL;

  CREATE TABLE IF NOT EXISTS public_api_keys (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id    UUID NOT NULL REFERENCES api_clients(id) ON DELETE CASCADE,
    key_hash     CHAR(64) NOT NULL UNIQUE,
    prefix       VARCHAR(32) NOT NULL,
    last4        CHAR(4),
    scopes       TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    label        VARCHAR(160),
    last_used_at TIMESTAMPTZ,
    expires_at   TIMESTAMPTZ,
    revoked_at   TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  ALTER TABLE public_api_keys ADD COLUMN IF NOT EXISTS last4 CHAR(4);

  CREATE INDEX IF NOT EXISTS idx_public_api_keys_active_prefix
    ON public_api_keys(prefix) WHERE revoked_at IS NULL;

  CREATE TABLE IF NOT EXISTS public_media_jobs (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id           UUID NOT NULL REFERENCES api_clients(id) ON DELETE RESTRICT,
    idempotency_key     VARCHAR(200) NOT NULL,
    operation           VARCHAR(32) NOT NULL CHECK (operation = 'poster'),
    state               VARCHAR(24) NOT NULL DEFAULT 'queued'
                        CHECK (state IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
    request_snapshot    JSONB NOT NULL,
    provider            VARCHAR(40),
    provider_config_id  VARCHAR(200),
    provider_model      VARCHAR(200),
    provider_request_id VARCHAR(200),
    provider_credential_token TEXT,
    provider_callback_expected BOOLEAN NOT NULL DEFAULT false,
    result              JSONB,
    error_code          VARCHAR(100),
    error_message       TEXT,
    credit_user_id      TEXT,
    credit_amount       INTEGER NOT NULL DEFAULT 0,
    credit_ref          VARCHAR(80),
    credit_state        VARCHAR(16) NOT NULL DEFAULT 'none'
                        CHECK (credit_state IN ('none', 'pending', 'charged', 'refunded')),
    credit_source       VARCHAR(16)
                        CHECK (credit_source IS NULL OR credit_source IN ('personal', 'enterprise')),
    credit_organization_id TEXT,
    poll_attempts       INTEGER NOT NULL DEFAULT 0,
    submission_claim_id UUID,
    submission_claimed_at TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    started_at          TIMESTAMPTZ,
    completed_at        TIMESTAMPTZ,
    cancelled_at        TIMESTAMPTZ,
    UNIQUE (client_id, idempotency_key)
  );

  ALTER TABLE public_media_jobs ADD COLUMN IF NOT EXISTS credit_user_id TEXT;
  ALTER TABLE public_media_jobs ADD COLUMN IF NOT EXISTS credit_amount INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE public_media_jobs ADD COLUMN IF NOT EXISTS credit_ref VARCHAR(80);
  ALTER TABLE public_media_jobs ADD COLUMN IF NOT EXISTS credit_state VARCHAR(16) NOT NULL DEFAULT 'none';
  ALTER TABLE public_media_jobs ADD COLUMN IF NOT EXISTS credit_source VARCHAR(16);
  ALTER TABLE public_media_jobs ADD COLUMN IF NOT EXISTS credit_organization_id TEXT;
  ALTER TABLE public_media_jobs ADD COLUMN IF NOT EXISTS poll_attempts INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE public_media_jobs ADD COLUMN IF NOT EXISTS submission_claim_id UUID;
  ALTER TABLE public_media_jobs ADD COLUMN IF NOT EXISTS submission_claimed_at TIMESTAMPTZ;
  ALTER TABLE public_media_jobs ADD COLUMN IF NOT EXISTS provider_config_id VARCHAR(200);
  ALTER TABLE public_media_jobs ADD COLUMN IF NOT EXISTS provider_credential_token TEXT;
  ALTER TABLE public_media_jobs ADD COLUMN IF NOT EXISTS provider_callback_expected BOOLEAN NOT NULL DEFAULT false;

  UPDATE public_media_jobs j
     SET credit_state = CASE
       WHEN EXISTS (
         SELECT 1 FROM credit_ledger l WHERE l.ref = 'refund:' || j.credit_ref
       ) OR EXISTS (
         SELECT 1 FROM enterprise_credit_ledger l WHERE l.ref = 'refund:' || j.credit_ref
       ) THEN 'refunded'
       WHEN EXISTS (
         SELECT 1 FROM credit_ledger l WHERE l.ref = j.credit_ref AND l.delta < 0
       ) OR EXISTS (
         SELECT 1 FROM enterprise_credit_ledger l WHERE l.ref = j.credit_ref AND l.delta < 0
       ) THEN 'charged'
       ELSE 'none'
     END
   WHERE j.credit_ref IS NOT NULL
     AND j.credit_amount > 0
     AND j.credit_state <> 'refunded';

  UPDATE public_media_jobs j
     SET credit_user_id = NULL,
         credit_amount = 0,
         credit_ref = NULL,
         credit_state = 'none',
         credit_source = NULL,
         credit_organization_id = NULL
   WHERE j.credit_ref IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM credit_ledger l
        WHERE l.ref = j.credit_ref AND l.delta < 0
     )
     AND NOT EXISTS (
       SELECT 1 FROM enterprise_credit_ledger l
        WHERE l.ref = j.credit_ref AND l.delta < 0
     );

  UPDATE public_media_jobs j
     SET credit_source = 'personal',
         credit_organization_id = NULL
   WHERE j.credit_ref IS NOT NULL
     AND j.credit_source IS NULL
     AND EXISTS (
       SELECT 1 FROM credit_ledger l
        WHERE l.ref = j.credit_ref AND l.delta < 0
     );

  UPDATE public_media_jobs j
     SET credit_source = 'enterprise',
         credit_organization_id = source.organization_id::text
    FROM (
      SELECT DISTINCT ON (ref) ref, organization_id
        FROM enterprise_credit_ledger
       WHERE ref IS NOT NULL AND delta < 0
       ORDER BY ref, created_at ASC
    ) source
   WHERE j.credit_ref = source.ref
     AND j.credit_source IS NULL;

  CREATE INDEX IF NOT EXISTS idx_public_media_jobs_pending
    ON public_media_jobs(state, updated_at)
    WHERE state IN ('queued', 'running');

  INSERT INTO media_provider_configs
    (id, label, use_case, provider, model, base_url, api_key_env, enabled, sort_order)
  VALUES
    (
      'fal-seedream-v5-pro-poster',
      'Seedream 5.0 Pro 海报生成（fal）',
      'media-poster',
      'fal',
      'bytedance/seedream/v5/pro/text-to-image',
      '',
      'FAL_KEY',
      true,
      10
    )
  ON CONFLICT (id) DO UPDATE SET
    label = EXCLUDED.label,
    use_case = EXCLUDED.use_case,
    provider = EXCLUDED.provider,
    model = EXCLUDED.model,
    base_url = EXCLUDED.base_url,
    api_key_env = EXCLUDED.api_key_env,
    enabled = EXCLUDED.enabled,
    sort_order = EXCLUDED.sort_order;
`;

let migrationPromise: Promise<void> | null = null;

export async function ensurePublicMediaSchema(): Promise<void> {
  const pool = getPool();
  if (!pool) {
    console.warn(
      "[public-media-schema] DATABASE_URL is not configured; schema was not applied",
    );
    return;
  }
  if (!migrationPromise) {
    migrationPromise = pool.query(PUBLIC_MEDIA_SCHEMA_SQL).then(() => undefined);
  }
  try {
    await migrationPromise;
  } catch (error) {
    migrationPromise = null;
    console.error("[public-media-schema] migration failed:", error);
    throw error;
  }
}
