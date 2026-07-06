-- A/B 分销测试种子数据
-- 用法：
--   psql "$DATABASE_URL" -f sql/ab_referral_test_seed.sql
--
-- 测试账号：
--   A 邀请人：18800000001 / 验证码 111111
--   B 被邀请人：18800000002 / 验证码 222222
--
-- 邀请码：
--   A: 248H248H250H308H248H248H24
--   B: TESD70YF8N4EKC7VVQ4A5Y9D9C
--
-- 推荐本地测试入口：
--   A: http://localhost:3000/api/dev-login?user=a&next=/agent/invite
--   B: http://localhost:3001/api/dev-login?user=b&next=/agent/pricing

BEGIN;

-- 兼容本地 OTP 表结构。
ALTER TABLE sms_codes ADD COLUMN IF NOT EXISTS code_hash TEXT;
ALTER TABLE sms_codes ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0;

-- 确保提现表存在（如果你已经跑过 migrations，可重复执行）。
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

-- 固定测试用户 ID，便于和 /api/dev-login?user=a|b 对齐。
DO $$
DECLARE
  v_a UUID := '11111111-1111-4111-8111-111111111111';
  v_b UUID := 'd3b2d383-cf45-48e9-b0fb-ddc8a2f92d4b';
BEGIN
  -- 清理 A/B 相关业务数据，保证测试可重复。
  DELETE FROM referral_withdrawal_requests WHERE user_id IN (v_a, v_b);
  DELETE FROM referral_commissions WHERE inviter_id IN (v_a, v_b) OR invitee_id IN (v_a, v_b);
  DELETE FROM orders WHERE user_id IN (v_a, v_b);
  DELETE FROM credit_ledger WHERE user_id IN (v_a, v_b);
  DELETE FROM referrals WHERE inviter_id IN (v_a, v_b) OR invitee_id IN (v_a, v_b);
  DELETE FROM sms_codes WHERE phone IN ('18800000001', '18800000002');
  DELETE FROM users WHERE id IN (v_a, v_b) OR phone IN ('18800000001', '18800000002');

  -- A/B 两个账号。
  INSERT INTO users (id, phone, nickname, credits)
  VALUES
    (v_a, '18800000001', '分销测试-邀请人A', 0),
    (v_b, '18800000002', '分销测试-被邀请人B', 0)
  ON CONFLICT (id) DO UPDATE
    SET phone = EXCLUDED.phone,
        nickname = EXCLUDED.nickname,
        credits = EXCLUDED.credits;

  -- 本地验证码：A=111111，B=222222。
  -- code_hash = sha256("${phone}:${code}:${SMS_CODE_PEPPER}")；本地默认 pepper 为空。
  INSERT INTO sms_codes (phone, code, code_hash, expires_at, attempts)
  VALUES
    ('18800000001', '111111', '5b5c9cd744f8c5ab83b58e6861cf608c5ff3a8636a5eeeb5ebb167914c531a40', now() + interval '24 hours', 0),
    ('18800000002', '222222', 'e2c06d90fde2a09ae2e44fa98aeaeb49a02b428494fed69187f2ce151ed16f77', now() + interval '24 hours', 0);

  -- A 已经成功邀请 B。B 购买 plan 套餐后会触发：
  --   A 获得 20% 现金返佣；
  --   B 获得 10% 额外算力。
  INSERT INTO referrals (inviter_id, invitee_id, rewarded)
  VALUES (v_a, v_b, FALSE)
  ON CONFLICT (invitee_id) DO UPDATE
    SET inviter_id = EXCLUDED.inviter_id,
        rewarded = FALSE;
END $$;

-- ¥1 测试订阅套餐：用于真实支付宝扫码/分销链路测试。
-- B 买它后预期：
--   B 到账 100 + 10 = 110 算力；
--   A 获得 ¥0.20 现金返佣。
INSERT INTO credit_packages (title, package_type, price_fen, credits, sort, active)
VALUES ('测试套餐', 'plan', 100, 100, 10, TRUE)
ON CONFLICT DO NOTHING;

UPDATE credit_packages
SET package_type = 'plan',
    price_fen = 100,
    credits = 100,
    sort = 10,
    active = TRUE
WHERE title = '测试套餐';

COMMIT;
