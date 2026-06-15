-- ───────────────────────────────────────────────────────────────────────────
-- 0002_alipay_credits.sql
-- 支付宝当面付 (alipay.trade.precreate) + 算力(credits)充值 — 数据库 schema
--
-- 运行方式：Supabase 控制台 → SQL Editor → 粘贴执行（幂等，可重复运行）。
-- 设计依据：.team/design-specs/payment-credits-system.md §3 + §0.5
--           （本仓库用 src/proxy.ts，路由前缀 /api/payment/*；本任务仅支付宝）
--
-- 自给自足：users 表若不存在则建最小版本；存在则只补 credits 列。
-- 核心安全点：
--   · credit_ledger UNIQUE(order_id, reason) → 同一订单同一原因只到账一次
--   · orders.provider_txn_id UNIQUE → 同一笔渠道交易只能对应一次到账
--   · credit_order() RPC 行锁 + 上述唯一约束 → 回调与轮询并发也只加一次算力
-- ───────────────────────────────────────────────────────────────────────────

-- 1) users —— 自给自足：不存在则建最小版本（与 0001 兼容：均用 IF NOT EXISTS）
CREATE TABLE IF NOT EXISTS users (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  credits     BIGINT NOT NULL DEFAULT 0
);

-- 1a) 已存在的 users 表：补算力余额列（幂等）
ALTER TABLE users ADD COLUMN IF NOT EXISTS credits BIGINT NOT NULL DEFAULT 0;
-- credits = 当前算力余额（与 credit_ledger 最新 balance_after 保持一致；
--           ledger 是真相，users.credits 是读快的物化缓存，同一事务更新）

-- 2) credit_packages —— 充值套餐（价格「分」→ 算力）
CREATE TABLE IF NOT EXISTS credit_packages (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  title       VARCHAR(50)  NOT NULL,                       -- 例: "体验包"
  package_type VARCHAR(10) NOT NULL DEFAULT 'topup'
              CHECK (package_type IN ('topup','plan')),
  price_fen   INTEGER NOT NULL CHECK (price_fen > 0),      -- 价格，单位「分」
  credits     INTEGER NOT NULL CHECK (credits > 0),        -- 到账算力
  sort        INTEGER NOT NULL DEFAULT 0,
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE credit_packages ADD COLUMN IF NOT EXISTS package_type VARCHAR(10) NOT NULL DEFAULT 'topup';
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'credit_packages_package_type_check'
  ) THEN
    ALTER TABLE credit_packages
      ADD CONSTRAINT credit_packages_package_type_check
      CHECK (package_type IN ('topup','plan'));
  END IF;
END $$;

-- 2a) 种子套餐（幂等：按 title 去重，仅在不存在时插入）。可由运营自行调整。
INSERT INTO credit_packages (title, package_type, price_fen, credits, sort)
SELECT v.title, v.package_type, v.price_fen, v.credits, v.sort
FROM (VALUES
  ('体验包', 'topup',  990,    100,    1),   -- ¥9.9   → 100 算力
  ('标准包', 'topup',  4900,   600,    2),   -- ¥49    → 600 算力
  ('专业包', 'topup',  9900,   1300,   3),   -- ¥99    → 1300 算力
  ('基础版', 'plan',   198000, 25000,  11),  -- ¥1,980 → 25,000 算力
  ('专业版', 'plan',   498000, 65500,  12),  -- ¥4,980 → 65,500 算力
  ('旗舰版', 'plan',   998000, 144600, 13)   -- ¥9,980 → 144,600 算力
) AS v(title, package_type, price_fen, credits, sort)
WHERE NOT EXISTS (
  SELECT 1 FROM credit_packages p
  WHERE p.title = v.title AND p.package_type = v.package_type
);

UPDATE credit_packages
SET package_type = 'plan',
    price_fen = v.price_fen,
    credits = v.credits,
    sort = v.sort,
    active = TRUE
FROM (VALUES
  ('基础版', 198000, 25000,  11),
  ('专业版', 498000, 65500,  12),
  ('旗舰版', 998000, 144600, 13)
) AS v(title, price_fen, credits, sort)
WHERE credit_packages.title = v.title;

-- 3) orders —— 订单
CREATE TABLE IF NOT EXISTS orders (
  id              UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  out_trade_no    VARCHAR(32) UNIQUE NOT NULL,             -- 商户订单号（≤32 字符，全局唯一）
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  package_id      UUID NOT NULL REFERENCES credit_packages(id),
  provider        VARCHAR(10) NOT NULL DEFAULT 'alipay'
                  CHECK (provider IN ('alipay')),          -- 本任务仅支付宝
  amount_fen      INTEGER NOT NULL CHECK (amount_fen > 0), -- 下单时金额快照（分）
  credits         INTEGER NOT NULL CHECK (credits > 0),    -- 应到账算力快照
  status          VARCHAR(10) NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','paid','failed','expired')),
  provider_txn_id VARCHAR(64),                             -- 支付宝 trade_no（成功后写入）
  qr_content      TEXT,                                    -- precreate 返回的 qr_code 串
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  paid_at         TIMESTAMPTZ,
  expires_at      TIMESTAMPTZ NOT NULL                     -- 二维码/订单过期时间（+10min）
);

CREATE INDEX IF NOT EXISTS idx_orders_user   ON orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
-- 渠道交易号唯一：同一笔支付宝交易只能对应一次到账（允许多个 NULL）
CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_provider_txn
  ON orders(provider_txn_id) WHERE provider_txn_id IS NOT NULL;

-- 4) credit_ledger —— 算力流水（不可变，审计 + 幂等）
CREATE TABLE IF NOT EXISTS credit_ledger (
  id             UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta          BIGINT  NOT NULL,                         -- 充值为正；后续消费为负
  balance_after  BIGINT  NOT NULL,                         -- 本次操作后余额
  reason         VARCHAR(30) NOT NULL,                     -- 'topup' | 'consume' | 'refund' | 'admin'
  order_id       UUID REFERENCES orders(id),               -- 充值时关联订单
  created_at     TIMESTAMPTZ DEFAULT NOW()
);

-- 幂等核心：同一订单 + 同一原因只能产生一条流水（topup 只到账一次）
CREATE UNIQUE INDEX IF NOT EXISTS uq_ledger_order_reason
  ON credit_ledger(order_id, reason) WHERE order_id IS NOT NULL;

-- 5) credit_order() —— 幂等到账 RPC（原子事务）
--    校验 order pending + 金额匹配 + provider_txn 未占用 → 标 paid + 加算力 + 写流水。
--    第二次同 order/txn 调用为 no-op，返回既有余额（credited=false）。
CREATE OR REPLACE FUNCTION credit_order(
  p_out_trade_no  TEXT,
  p_provider_txn  TEXT,
  p_amount_fen    INTEGER
) RETURNS TABLE (credited BOOLEAN, new_balance BIGINT)
LANGUAGE plpgsql AS $$
DECLARE
  v_order   orders%ROWTYPE;
  v_balance BIGINT;
BEGIN
  -- 行锁，防回调/轮询并发双花
  SELECT * INTO v_order FROM orders WHERE out_trade_no = p_out_trade_no FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  -- 已到账（幂等短路）：返回既有余额，不重复加
  IF v_order.status = 'paid' THEN
    SELECT credits INTO v_balance FROM users WHERE id = v_order.user_id;
    RETURN QUERY SELECT FALSE, v_balance;
    RETURN;
  END IF;

  -- failed/expired 不可到账
  IF v_order.status <> 'pending' THEN
    RAISE EXCEPTION 'order_not_payable';
  END IF;

  -- 金额核对：实付必须等于下单金额快照
  IF p_amount_fen IS DISTINCT FROM v_order.amount_fen THEN
    RAISE EXCEPTION 'amount_mismatch';
  END IF;

  -- 加算力（users.credits 物化 + ledger 真相，同一事务）
  UPDATE users SET credits = credits + v_order.credits
    WHERE id = v_order.user_id
    RETURNING credits INTO v_balance;

  -- 若并发已插入，UNIQUE(order_id,reason) 抛错 → 整事务回滚，不重复加
  INSERT INTO credit_ledger (user_id, delta, balance_after, reason, order_id)
    VALUES (v_order.user_id, v_order.credits, v_balance, 'topup', v_order.id);

  -- 写回订单状态 + 渠道交易号（provider_txn 唯一索引兜底防同一交易跨单复用）
  UPDATE orders
    SET status = 'paid', paid_at = NOW(), provider_txn_id = p_provider_txn
    WHERE id = v_order.id;

  RETURN QUERY SELECT TRUE, v_balance;
END;
$$;
