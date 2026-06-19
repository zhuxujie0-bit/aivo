-- ───────────────────────────────────────────────────────────────────────────
-- 0012_referrals.sql
-- 邀请好友 (referrals) + 一次性领算力 (welcome credit claim) — 数据库 schema
--
-- 运行方式：自托管 PG（本项目已从 Supabase 迁移到自托管 PostgreSQL）：
--   psql "$DATABASE_URL" -f supabase/migrations/0012_referrals.sql
-- 幂等：全部 CREATE/ALTER … IF NOT EXISTS，可重复执行。纯增量 —— 不改动任何已有列。
-- 风格仿 0010_*/0011_projects.sql（plain SQL，逐句幂等，不用 DO $$ 块）。
--
-- 依赖 0002_alipay_credits.sql 的 users 表 + credit_ledger，
-- 复用 0005_consume_credits.sql 的 refund_credits()（+amount 发放 RPC，按 ref 幂等）。
--
-- 设计要点：
--   · 邀请码不入库 —— 由 user_id 确定性派生（src/lib/referrals.ts referralCodeFor()），
--     稳定且无需为每个用户多存一列。解析码 → 候选 inviter（见数据层 resolveInviter()）。
--   · referrals 表记录 inviter→invitee 关系；UNIQUE(invitee_id) 保证「每个新用户只算
--     一次被邀」（防重复发放的核心约束）。rewarded 标记双方 +100 算力是否已发。
--   · 发放走 refund_credits(user_id, 100, 'referral', ref)，ref 唯一 → 同一笔奖励只入账
--     一次（与充值 credit_order 的幂等思路一致）。
--   · 领算力：users.welcome_credit_claimed_at 时间戳列，NULL = 未领。一次性，按列防重领。
-- 鉴权全部在 API route 层（/api/credits/claim 经 src/proxy.ts 守卫 + engintel_uid 验签），
-- 前端不直接查库，故无需 RLS。
-- ───────────────────────────────────────────────────────────────────────────

-- 1) referrals —— 邀请关系 + 发放状态
CREATE TABLE IF NOT EXISTS referrals (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inviter_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,  -- 邀请人
  invitee_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,  -- 被邀请人（新注册）
  rewarded    BOOLEAN NOT NULL DEFAULT FALSE,                        -- 双方 +100 是否已发
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 核心防重：每个被邀请人只能被记一次（同一 invitee 第二次写入直接冲突 → 数据层吞掉）。
CREATE UNIQUE INDEX IF NOT EXISTS uq_referrals_invitee ON referrals (invitee_id);
-- 按邀请人查「我邀请了多少人 / 已得多少算力」（invite 页统计）。
CREATE INDEX IF NOT EXISTS idx_referrals_inviter ON referrals (inviter_id, created_at DESC);

-- 2) 一次性领算力 —— users 上补一列时间戳（NULL = 未领；非空 = 已领时间）。
--    幂等补列，任何环境（含从未跑过本迁移的）执行后都拥有该列。
ALTER TABLE users ADD COLUMN IF NOT EXISTS welcome_credit_claimed_at TIMESTAMPTZ;

-- 3) claim_welcome_credit() —— 一次性发放欢迎算力（行锁 + 列幂等 + 写流水）。
--    幂等：welcome_credit_claimed_at 已非空 → 直接返回当前余额（credited=FALSE），不重发。
--    复用与 refund_credits 相同的入账模式：users.credits += amount + 写 +amount ledger。
--    ref = 'welcome:<user_id>' 唯一 → 即便并发也只入账一次（uq_ledger_ref 兜底）。
--    返回 (credited, new_balance)。
CREATE OR REPLACE FUNCTION claim_welcome_credit(
  p_user_id  UUID,
  p_amount   INTEGER
) RETURNS TABLE (credited BOOLEAN, new_balance BIGINT)
LANGUAGE plpgsql AS $$
DECLARE
  v_balance BIGINT;
  v_claimed TIMESTAMPTZ;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'invalid_amount';
  END IF;

  -- 行锁：防同一用户并发双领。
  SELECT credits, welcome_credit_claimed_at
    INTO v_balance, v_claimed
    FROM users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user_not_found';
  END IF;

  -- 已领过（幂等短路）：返回既有余额，不重复发。
  IF v_claimed IS NOT NULL THEN
    RETURN QUERY SELECT FALSE, v_balance;
    RETURN;
  END IF;

  -- 发放：加算力 + 标记领取时间（同一事务）。
  UPDATE users
    SET credits = credits + p_amount,
        welcome_credit_claimed_at = now()
    WHERE id = p_user_id
    RETURNING credits INTO v_balance;

  -- 写流水（reason='welcome'，ref 唯一防并发重复入账）。
  INSERT INTO credit_ledger (user_id, delta, balance_after, reason, ref)
    VALUES (p_user_id, p_amount, v_balance, 'welcome', 'welcome:' || p_user_id::text);

  RETURN QUERY SELECT TRUE, v_balance;
END;
$$;
