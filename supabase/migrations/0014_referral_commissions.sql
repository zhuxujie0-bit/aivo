-- ───────────────────────────────────────────────────────────────────────────
-- 0014_referral_commissions.sql
-- Referral cash commission ledger for paid invitee orders.
--
-- Idempotent: safe to run in environments where the table or unique order
-- index already exists.
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS referral_commissions (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_id          UUID NOT NULL REFERENCES referrals(id) ON DELETE CASCADE,
  order_id             UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  inviter_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invitee_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  commission_fen       INTEGER NOT NULL CHECK (commission_fen >= 0),
  friend_bonus_credits INTEGER NOT NULL DEFAULT 0 CHECK (friend_bonus_credits >= 0),
  status               VARCHAR(20) NOT NULL DEFAULT 'available',
  available_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_referral_commissions_order
  ON referral_commissions(order_id);

CREATE INDEX IF NOT EXISTS idx_referral_commissions_inviter
  ON referral_commissions(inviter_id, status, available_at DESC);
