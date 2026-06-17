-- ───────────────────────────────────────────────────────────────────────────
-- 0010_generated_assets.sql
-- 用户级生成资产表 —— 修复「扣费成功但离开页面后结果丢失」的根因。
--
-- 背景：图片/视频生成此前只在「客户端」落库（页面收到 SSE/轮询结果后才写 Supabase），
--      用户提前离开 → 结果进了一条已关闭的流 / 轮询停止 → 永不持久化、白扣费，
--      且旧 loadGenerations 不按 user 过滤（跨用户隐私泄露）。
--
-- 方案：服务端在「提交后」即 createPending；fal/Ark 一旦完成（同步路由内 / video-status
--      轮询命中 / instrumentation 后台 sweeper 兜底）就 markDone 落库；真失败才 markFailed
--      并退费。读取改为按 user_id 作用域的 /api/generations。
--
-- 运行方式：psql / Supabase SQL Editor 粘贴执行（幂等，可重复运行）。
--
-- 设计要点：
--   · user_id 与 engintel_uid / credits 体系对齐（TEXT）。
--   · charge_ref 存「扣费幂等键」——capture 路径（video-status / sweeper）仅凭 request_id
--     即可对账退费：refund_credits(user_id, cost, 'refund:<reason>', 'refund:<charge_ref>')。
--   · urls JSONB 同时承载图片(多张)与视频(单条)的产物 URL，避免每种 kind 改表。
--   · 鉴权全部在 API route 层（proxy.ts 已门控 /api/generations、/api/generate*、
--     /api/video-status），前端不直连 PG，故无需 RLS。
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS generated_assets (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        TEXT,                                  -- 与 engintel_uid / credits 对齐（降级未登录时可空）
  kind           TEXT NOT NULL,                         -- 'image' | 'video'
  provider       TEXT,                                  -- 'fal' | 'ark'（openai 走 fal 也记 'fal'）
  status         TEXT NOT NULL DEFAULT 'pending',       -- 'pending' | 'done' | 'failed'
  request_id     TEXT,                                  -- fal request_id / ark task id（视频异步对账用）
  model          TEXT,                                  -- 轮询 / 抓取结果所需的 model id
  cost           INT  NOT NULL DEFAULT 0,               -- 本次扣费算力（真失败时按此退）
  charge_ref     TEXT,                                  -- 扣费幂等键（退费对账用，仅凭 request_id 即可重建）
  charge_reason  TEXT,                                  -- 扣费原因（ledger 文案，退费时原样带回）
  prompt_preview TEXT,
  urls           JSONB NOT NULL DEFAULT '[]'::jsonb,    -- 图片：多张；视频：单条 [url]
  thumbnail_url  TEXT,
  context        TEXT,
  error          TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 按用户查历史（/api/generations 列表，倒序）。
CREATE INDEX IF NOT EXISTS idx_generated_assets_user
  ON generated_assets (user_id, created_at DESC);

-- sweeper 扫「滞留的 pending 视频任务」：按 status + provider 过滤、按 created_at 取旧的。
CREATE INDEX IF NOT EXISTS idx_generated_assets_pending
  ON generated_assets (status, provider, created_at);
