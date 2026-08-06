-- ───────────────────────────────────────────────────────────────────────────
-- 0005_consume_credits.sql
-- 算力扣费 (credit deduction) — 生成时真实扣减用户余额 + 写流水 + 失败回滚
--
-- 运行方式：Supabase 控制台 → SQL Editor → 粘贴执行（幂等，可重复运行）。
-- 依赖 0002_alipay_credits.sql 的 users.credits + credit_ledger 表。
--
-- 设计要点：
--   · consume_credits() —— 行锁 (SELECT … FOR UPDATE) 防并发超额扣费；
--     余额不足抛 'insufficient_credits'；否则 credits -= amount、写 -amount 流水。
--   · ref 唯一索引 → 同一 ref 的重试扣费是 no-op（幂等，不重复扣）。
--   · refund_credits() —— 失败回滚：credits += amount、写 +amount 流水（同样按 ref 幂等）。
--
-- 注意：本文件刻意不使用 DO $$ 块（plain SQL，逐句幂等）。
-- ───────────────────────────────────────────────────────────────────────────

-- 1) credit_ledger.ref —— 业务幂等键（生成请求/订单等）。可空。
--    充值(topup)走 order_id 幂等；消费(consume)/退款(refund)走 ref 幂等。
ALTER TABLE credit_ledger ADD COLUMN IF NOT EXISTS ref VARCHAR(80);

-- 1a) ref 幂等：同一 ref 全局只能产生一条流水（充值时 ref 为 NULL → 不受约束）。
--     这样：同一 ref 的重试扣费命中唯一冲突 → RPC 内短路为 no-op，不重复扣。
CREATE UNIQUE INDEX IF NOT EXISTS uq_ledger_ref
  ON credit_ledger(ref) WHERE ref IS NOT NULL;

-- 2) consume_credits() —— 原子扣费（行锁 + 余额校验 + 写流水）。
--    幂等：若 p_ref 已存在流水（同一 ref 已扣过）→ 直接返回当前余额，不再扣。
--    余额不足 → RAISE 'insufficient_credits'（整事务回滚，不扣不写流水）。
--    返回扣费后的最新余额。
CREATE OR REPLACE FUNCTION consume_credits(
  p_user_id  UUID,
  p_amount   INTEGER,
  p_reason   TEXT,
  p_ref      TEXT DEFAULT NULL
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

  -- 幂等短路：同一 ref 已有流水 → 返回当前余额，不重复扣。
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

  -- 行锁：防并发生成同时扣费造成超额。
  SELECT credits INTO v_balance FROM users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user_not_found';
  END IF;

  -- 等待余额行锁期间，另一个同 ref 请求可能已完成扣费；锁后必须重查。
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

  -- 若并发已用同一 ref 插入，uq_ledger_ref 抛冲突 → 整事务回滚，不重复扣。
  INSERT INTO credit_ledger (user_id, delta, balance_after, reason, ref)
    VALUES (p_user_id, -p_amount, v_balance, p_reason, p_ref);

  RETURN v_balance;
END;
$$;

-- 3) refund_credits() —— 失败回滚（生成失败把已扣算力退回）。
--    幂等：同一 ref 已退过 → 返回当前余额，不重复退。
--    返回退款后的最新余额。
CREATE OR REPLACE FUNCTION refund_credits(
  p_user_id  UUID,
  p_amount   INTEGER,
  p_reason   TEXT,
  p_ref      TEXT DEFAULT NULL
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

  -- 幂等短路：同一 ref 已退过 → 返回当前余额。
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

  -- 等待余额行锁期间，另一个同 ref 请求可能已完成退款；锁后必须重查。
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
