-- ───────────────────────────────────────────────────────────────────────────
-- 0015_referral_withdrawals.sql
-- Saved payout profiles + admin-managed referral withdrawal requests.
--
-- Idempotent: safe on environments where referral_commissions already exists
-- with a richer schema.
-- ───────────────────────────────────────────────────────────────────────────

ALTER TABLE referral_commissions
  ADD COLUMN IF NOT EXISTS order_amount_fen INTEGER NOT NULL DEFAULT 0 CHECK (order_amount_fen >= 0);

ALTER TABLE referral_commissions
  ADD COLUMN IF NOT EXISTS withdrawn_at TIMESTAMPTZ;

ALTER TABLE referral_commissions
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'referral_commissions'::regclass
       AND conname = 'referral_commissions_status_check'
  ) THEN
    ALTER TABLE referral_commissions
      ADD CONSTRAINT referral_commissions_status_check
      CHECK (status IN ('pending', 'available', 'withdrawn', 'cancelled'));
  END IF;
END$$;

CREATE TABLE IF NOT EXISTS user_payout_profiles (
  user_id          UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  payout_method    VARCHAR(20) NOT NULL CHECK (payout_method IN ('alipay', 'bank')),
  account_name     VARCHAR(100) NOT NULL DEFAULT '',
  alipay_account   VARCHAR(160),
  bank_name        VARCHAR(160),
  bank_card_no     VARCHAR(64),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS referral_withdrawal_requests (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_fen       INTEGER NOT NULL CHECK (amount_fen > 0),
  payout_method    VARCHAR(20) NOT NULL CHECK (payout_method IN ('alipay', 'bank')),
  account_name     VARCHAR(100) NOT NULL DEFAULT '',
  alipay_account   VARCHAR(160),
  bank_name        VARCHAR(160),
  bank_card_no     VARCHAR(64),
  status           VARCHAR(20) NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending', 'paid', 'rejected')),
  admin_note       TEXT,
  processed_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE referral_withdrawal_requests
  ADD COLUMN IF NOT EXISTS admin_note TEXT;

ALTER TABLE referral_withdrawal_requests
  ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ;

ALTER TABLE referral_withdrawal_requests
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE referral_withdrawal_requests
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_referral_withdrawal_requests_user
  ON referral_withdrawal_requests(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_referral_withdrawal_requests_status
  ON referral_withdrawal_requests(status, created_at DESC);

CREATE TABLE IF NOT EXISTS referral_withdrawal_request_items (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id       UUID NOT NULL REFERENCES referral_withdrawal_requests(id) ON DELETE CASCADE,
  commission_id    UUID NOT NULL REFERENCES referral_commissions(id) ON DELETE CASCADE,
  amount_fen       INTEGER NOT NULL CHECK (amount_fen > 0),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (request_id, commission_id)
);

CREATE INDEX IF NOT EXISTS idx_referral_withdrawal_request_items_request
  ON referral_withdrawal_request_items(request_id);

CREATE INDEX IF NOT EXISTS idx_referral_withdrawal_request_items_commission
  ON referral_withdrawal_request_items(commission_id);

ALTER TABLE referral_commissions
  ADD COLUMN IF NOT EXISTS withdrawal_request_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'referral_commissions'::regclass
       AND conname = 'referral_commissions_withdrawal_request_id_fkey'
  ) THEN
    ALTER TABLE referral_commissions
      ADD CONSTRAINT referral_commissions_withdrawal_request_id_fkey
      FOREIGN KEY (withdrawal_request_id) REFERENCES referral_withdrawal_requests(id) ON DELETE SET NULL;
  END IF;
END$$;

CREATE INDEX IF NOT EXISTS idx_referral_commissions_withdrawal_request
  ON referral_commissions(withdrawal_request_id)
  WHERE withdrawal_request_id IS NOT NULL;
