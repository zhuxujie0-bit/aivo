-- 0017_referral_cash_commissions.sql
-- New referral program:
--   inviter: 20% cash commission on invited friend's personal plan purchase.
--   friend : 10% extra credits on that paid personal plan.
-- Cash commission is recorded as pending first; operations can mark it available
-- after the 1-3 business day settlement window.

CREATE TABLE IF NOT EXISTS referral_commissions (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_id          UUID NOT NULL REFERENCES referrals(id) ON DELETE CASCADE,
  order_id             UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  inviter_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invitee_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_amount_fen     INTEGER NOT NULL CHECK (order_amount_fen >= 0),
  commission_fen       INTEGER NOT NULL CHECK (commission_fen >= 0),
  friend_bonus_credits INTEGER NOT NULL DEFAULT 0 CHECK (friend_bonus_credits >= 0),
  status               TEXT NOT NULL DEFAULT 'pending'
                       CHECK (status IN ('pending', 'available', 'withdrawn', 'cancelled')),
  available_at         TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '3 days'),
  withdrawn_at         TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_referral_commissions_order
  ON referral_commissions(order_id);

CREATE INDEX IF NOT EXISTS idx_referral_commissions_inviter
  ON referral_commissions(inviter_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_referral_commissions_status
  ON referral_commissions(status, available_at);
