-- Preserve the legacy text service_account_id columns for historical service
-- jobs. Account-key jobs add UUID api_client_id ownership alongside the
-- existing schema so databases that already ran 0032 migrate safely.

ALTER TABLE service_media_jobs
  ADD COLUMN IF NOT EXISTS api_client_id UUID REFERENCES api_clients(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS credit_user_id UUID,
  ADD COLUMN IF NOT EXISTS credit_amount INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS credit_ref VARCHAR(160),
  ADD COLUMN IF NOT EXISTS credit_source VARCHAR(32),
  ADD COLUMN IF NOT EXISTS credit_organization_id UUID,
  ADD COLUMN IF NOT EXISTS credit_state VARCHAR(16) NOT NULL DEFAULT 'unbilled';

ALTER TABLE service_media_idempotency
  ADD COLUMN IF NOT EXISTS api_client_id UUID REFERENCES api_clients(id) ON DELETE RESTRICT;

ALTER TABLE service_media_ledger
  ADD COLUMN IF NOT EXISTS api_client_id UUID REFERENCES api_clients(id) ON DELETE RESTRICT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'service_media_jobs_credit_state_check'
  ) THEN
    ALTER TABLE service_media_jobs
      ADD CONSTRAINT service_media_jobs_credit_state_check
      CHECK (credit_state IN ('unbilled', 'pending', 'charged', 'refunding', 'refunded'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_service_media_jobs_credit_ref
  ON service_media_jobs (credit_ref)
  WHERE credit_ref IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_service_media_idempotency_api_client_workspace_key
  ON service_media_idempotency (api_client_id, workspace_id, idempotency_key)
  WHERE api_client_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_service_media_jobs_api_client_workspace_created
  ON service_media_jobs (api_client_id, workspace_id, created_at DESC)
  WHERE api_client_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_service_media_ledger_api_client_workspace_created
  ON service_media_ledger (api_client_id, workspace_id, created_at DESC)
  WHERE api_client_id IS NOT NULL;
