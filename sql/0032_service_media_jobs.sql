-- Service-to-service media jobs for AIVOYA.  This ledger is audit-only: it is
-- intentionally separate from the browser user's credits/ledger tables.
CREATE TABLE IF NOT EXISTS service_media_jobs (
  id                   VARCHAR(64) PRIMARY KEY,
  service_account_id   VARCHAR(120) NOT NULL,
  workspace_id         VARCHAR(120) NOT NULL,
  operation            VARCHAR(32) NOT NULL CHECK (operation IN (
    'poster', 'product_image', 'scene_replace', 'cutout', 'upscale', 'recolor', 'image_translate'
  )),
  state                VARCHAR(16) NOT NULL DEFAULT 'queued' CHECK (state IN (
    'queued', 'running', 'succeeded', 'failed', 'cancelled'
  )),
  request_snapshot     JSONB NOT NULL,
  result               JSONB,
  error_code           VARCHAR(80),
  error_message        VARCHAR(256),
  internal_provider    VARCHAR(80),
  internal_model       VARCHAR(255),
  started_at           TIMESTAMPTZ,
  completed_at         TIMESTAMPTZ,
  cancelled_at         TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_service_media_jobs_workspace_created
  ON service_media_jobs (service_account_id, workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS service_media_idempotency (
  service_account_id   VARCHAR(120) NOT NULL,
  workspace_id         VARCHAR(120) NOT NULL,
  idempotency_key      VARCHAR(200) NOT NULL,
  request_fingerprint  CHAR(64) NOT NULL,
  job_id               VARCHAR(64) NOT NULL REFERENCES service_media_jobs(id) ON DELETE CASCADE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (service_account_id, workspace_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS service_media_events (
  id                   BIGSERIAL PRIMARY KEY,
  job_id               VARCHAR(64) NOT NULL REFERENCES service_media_jobs(id) ON DELETE CASCADE,
  state                VARCHAR(16) NOT NULL CHECK (state IN (
    'queued', 'running', 'succeeded', 'failed', 'cancelled'
  )),
  type                 VARCHAR(40) NOT NULL,
  data                 JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_service_media_events_job_id
  ON service_media_events (job_id, id ASC);

CREATE TABLE IF NOT EXISTS service_media_ledger (
  id                   BIGSERIAL PRIMARY KEY,
  job_id               VARCHAR(64) NOT NULL REFERENCES service_media_jobs(id) ON DELETE CASCADE,
  service_account_id   VARCHAR(120) NOT NULL,
  workspace_id         VARCHAR(120) NOT NULL,
  operation            VARCHAR(32) NOT NULL,
  entry_type           VARCHAR(32) NOT NULL,
  cost_metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_service_media_ledger_workspace_created
  ON service_media_ledger (service_account_id, workspace_id, created_at DESC);
