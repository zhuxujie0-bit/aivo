-- 0018_referral_withdrawal_requests.sql
-- Cash withdrawal requests for referral commissions.

CREATE TABLE IF NOT EXISTS referral_withdrawal_requests (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_fen         INTEGER NOT NULL CHECK (amount_fen > 0),
  payout_method      TEXT NOT NULL CHECK (payout_method IN ('alipay', 'bank')),
  account_name       TEXT NOT NULL,
  alipay_account     TEXT,
  bank_name          TEXT,
  bank_card_no       TEXT,
  status             TEXT NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'processing', 'paid', 'rejected', 'cancelled')),
  note               TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at       TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_referral_withdrawal_requests_user
  ON referral_withdrawal_requests(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_referral_withdrawal_requests_status
  ON referral_withdrawal_requests(status, created_at DESC);
