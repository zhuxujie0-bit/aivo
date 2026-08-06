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

ALTER TABLE service_media_jobs
  DROP CONSTRAINT IF EXISTS service_media_jobs_credit_state_check;

ALTER TABLE service_media_jobs
  ADD CONSTRAINT service_media_jobs_credit_state_check
  CHECK (credit_state IN ('unbilled', 'pending', 'charged', 'refunding', 'refunded'));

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

-- Account-media settlement depends on lock-safe ref idempotency. Replacing the
-- existing RPCs here makes rerunning 0033 upgrade environments that already
-- have the older pre-lock ref check from 0005.
CREATE OR REPLACE FUNCTION consume_credits(
  p_user_id UUID,
  p_amount INTEGER,
  p_reason TEXT,
  p_ref TEXT DEFAULT NULL
) RETURNS BIGINT
LANGUAGE plpgsql AS $$
DECLARE
  v_balance BIGINT;
  v_existing BIGINT;
  v_existing_user UUID;
  v_existing_delta BIGINT;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'invalid_amount';
  END IF;

  IF p_ref IS NOT NULL THEN
    SELECT user_id, delta, balance_after
      INTO v_existing_user, v_existing_delta, v_existing
      FROM credit_ledger WHERE ref = p_ref LIMIT 1;
    IF FOUND THEN
      IF v_existing_user IS DISTINCT FROM p_user_id
         OR v_existing_delta IS DISTINCT FROM -p_amount THEN
        RAISE EXCEPTION 'credit_ref_mismatch';
      END IF;
      RETURN v_existing;
    END IF;
  END IF;

  SELECT credits INTO v_balance FROM users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user_not_found';
  END IF;

  IF p_ref IS NOT NULL THEN
    SELECT user_id, delta, balance_after
      INTO v_existing_user, v_existing_delta, v_existing
      FROM credit_ledger WHERE ref = p_ref LIMIT 1;
    IF FOUND THEN
      IF v_existing_user IS DISTINCT FROM p_user_id
         OR v_existing_delta IS DISTINCT FROM -p_amount THEN
        RAISE EXCEPTION 'credit_ref_mismatch';
      END IF;
      RETURN v_existing;
    END IF;
  END IF;

  IF v_balance < p_amount THEN
    RAISE EXCEPTION 'insufficient_credits';
  END IF;

  UPDATE users SET credits = credits - p_amount
    WHERE id = p_user_id
    RETURNING credits INTO v_balance;

  INSERT INTO credit_ledger (user_id, delta, balance_after, reason, ref)
    VALUES (p_user_id, -p_amount, v_balance, p_reason, p_ref);
  RETURN v_balance;
END;
$$;

CREATE OR REPLACE FUNCTION refund_credits(
  p_user_id UUID,
  p_amount INTEGER,
  p_reason TEXT,
  p_ref TEXT DEFAULT NULL
) RETURNS BIGINT
LANGUAGE plpgsql AS $$
DECLARE
  v_balance BIGINT;
  v_existing BIGINT;
  v_existing_user UUID;
  v_existing_delta BIGINT;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'invalid_amount';
  END IF;

  IF p_ref IS NOT NULL THEN
    SELECT user_id, delta, balance_after
      INTO v_existing_user, v_existing_delta, v_existing
      FROM credit_ledger WHERE ref = p_ref LIMIT 1;
    IF FOUND THEN
      IF v_existing_user IS DISTINCT FROM p_user_id
         OR v_existing_delta IS DISTINCT FROM p_amount THEN
        RAISE EXCEPTION 'credit_ref_mismatch';
      END IF;
      RETURN v_existing;
    END IF;
  END IF;

  SELECT credits INTO v_balance FROM users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user_not_found';
  END IF;

  IF p_ref IS NOT NULL THEN
    SELECT user_id, delta, balance_after
      INTO v_existing_user, v_existing_delta, v_existing
      FROM credit_ledger WHERE ref = p_ref LIMIT 1;
    IF FOUND THEN
      IF v_existing_user IS DISTINCT FROM p_user_id
         OR v_existing_delta IS DISTINCT FROM p_amount THEN
        RAISE EXCEPTION 'credit_ref_mismatch';
      END IF;
      RETURN v_existing;
    END IF;
  END IF;

  UPDATE users SET credits = credits + p_amount
    WHERE id = p_user_id
    RETURNING credits INTO v_balance;

  INSERT INTO credit_ledger (user_id, delta, balance_after, reason, ref)
    VALUES (p_user_id, p_amount, v_balance, p_reason, p_ref);
  RETURN v_balance;
END;
$$;
