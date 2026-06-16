-- ───────────────────────────────────────────────────────────────────────────
-- 0007_admin_stats.sql
-- 后台仪表盘图表 — 时序聚合 RPC
--
-- 运行方式：Supabase 控制台 → SQL Editor 粘贴执行，或通过 Supabase MCP apply_migration。
-- 幂等：CREATE OR REPLACE FUNCTION，可重复运行。
--
-- 单次往返返回仪表盘全部图表所需的聚合数据（全部在 SQL 内 date_trunc / group by 完成，
-- 不在 JS 层聚合）。时区固定 Asia/Shanghai（UTC+8），按运营所在地的“自然日”切分。
--
-- 返回 JSON：
--   { series:   [{ d, revenueFen, orders, signups, issued, consumed }, ...]  连续日期、空缺补 0
--     byReason: [{ reason, consumed }, ...]   按 ledger reason 前缀分组的消耗
--     byStatus: [{ status, count }, ...] }     全量订单按状态分布（不限时间窗）
-- ───────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION admin_timeseries(p_days INTEGER DEFAULT 30)
RETURNS JSON
LANGUAGE sql
STABLE
AS $$
WITH
-- 入参夹取在 1..365，避免异常区间。
bounds AS (
  SELECT LEAST(GREATEST(COALESCE(p_days, 30), 1), 365) AS days
),
-- 连续日期轴（CN 自然日），用于补齐空缺日。
days AS (
  SELECT generate_series(
    date_trunc('day', now() AT TIME ZONE 'Asia/Shanghai') - make_interval(days => (SELECT days - 1 FROM bounds)),
    date_trunc('day', now() AT TIME ZONE 'Asia/Shanghai'),
    interval '1 day'
  )::date AS d
),
window_start AS (
  SELECT date_trunc('day', now() AT TIME ZONE 'Asia/Shanghai') - make_interval(days => (SELECT days - 1 FROM bounds)) AS ts
),
rev AS (
  SELECT date_trunc('day', paid_at AT TIME ZONE 'Asia/Shanghai')::date AS d,
         sum(amount_fen) AS fen, count(*) AS n
  FROM orders
  WHERE status = 'paid' AND paid_at IS NOT NULL
    AND (paid_at AT TIME ZONE 'Asia/Shanghai') >= (SELECT ts FROM window_start)
  GROUP BY 1
),
signup AS (
  SELECT date_trunc('day', created_at AT TIME ZONE 'Asia/Shanghai')::date AS d, count(*) AS n
  FROM users
  WHERE (created_at AT TIME ZONE 'Asia/Shanghai') >= (SELECT ts FROM window_start)
  GROUP BY 1
),
cred AS (
  SELECT date_trunc('day', created_at AT TIME ZONE 'Asia/Shanghai')::date AS d,
         sum(CASE WHEN delta > 0 THEN delta ELSE 0 END) AS issued,
         sum(CASE WHEN delta < 0 THEN -delta ELSE 0 END) AS consumed
  FROM credit_ledger
  WHERE (created_at AT TIME ZONE 'Asia/Shanghai') >= (SELECT ts FROM window_start)
  GROUP BY 1
),
-- 功能消耗分布：按 reason 的前缀分组（reason 形如 "ai-tool:enhance" / "admin-adjust:..."）。
by_reason AS (
  SELECT split_part(reason, ':', 1) AS reason, sum(-delta) AS consumed
  FROM credit_ledger
  WHERE delta < 0
    AND (created_at AT TIME ZONE 'Asia/Shanghai') >= (SELECT ts FROM window_start)
  GROUP BY 1
  ORDER BY 2 DESC
),
-- 订单状态分布：全量（不限时间窗，反映总体健康度）。
by_status AS (
  SELECT status, count(*) AS n
  FROM orders
  GROUP BY 1
  ORDER BY 2 DESC
)
SELECT json_build_object(
  'days', (SELECT days FROM bounds),
  'series', COALESCE((
    SELECT json_agg(json_build_object(
      'd', to_char(d.d, 'MM-DD'),
      'date', to_char(d.d, 'YYYY-MM-DD'),
      'revenueFen', COALESCE(rev.fen, 0),
      'orders', COALESCE(rev.n, 0),
      'signups', COALESCE(signup.n, 0),
      'issued', COALESCE(cred.issued, 0),
      'consumed', COALESCE(cred.consumed, 0)
    ) ORDER BY d.d)
    FROM days d
    LEFT JOIN rev ON rev.d = d.d
    LEFT JOIN signup ON signup.d = d.d
    LEFT JOIN cred ON cred.d = d.d
  ), '[]'::json),
  'byReason', COALESCE((
    SELECT json_agg(json_build_object('reason', reason, 'consumed', consumed))
    FROM by_reason
  ), '[]'::json),
  'byStatus', COALESCE((
    SELECT json_agg(json_build_object('status', status, 'count', n))
    FROM by_status
  ), '[]'::json)
);
$$;
