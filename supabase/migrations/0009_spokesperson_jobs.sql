-- ───────────────────────────────────────────────────────────────────────────
-- 0009_spokesperson_jobs.sql
-- 口播数字人「一键复刻」任务表 — 贯穿 6 步流程，支撑长任务恢复 / 历史 / 退费对账。
--
-- 运行方式：Supabase 控制台 → SQL Editor → 粘贴执行（幂等，可重复运行），
--          或 Supabase MCP apply_migration（项目 btaxrkljkjlzykzryoep）。
--
-- 设计：每步产物存进 inputs/outputs jsonb，避免每加一个字段就改表。
--      user_id 与 engintel_uid / credits 体系对齐（TEXT）。
-- 鉴权全部在 API route（service_role key）层处理，前端不直接查 Supabase，故无需 RLS。
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS spokesperson_jobs (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        TEXT NOT NULL,                  -- 与 engintel_uid / credits 对齐
  status         TEXT NOT NULL DEFAULT 'draft',  -- draft|extracting|rewriting|tts|rendering|done|failed
  stage          TEXT,                           -- 当前/最近完成的步骤标签（自由文本）
  inputs         JSONB NOT NULL DEFAULT '{}'::jsonb,  -- 来源链接/原文案/产品/比例/clipUrl/sampleAudioUrl…
  outputs        JSONB NOT NULL DEFAULT '{}'::jsonb,  -- rewritten/voiceId/audioUrl/falRequestId/resultUrl…
  error          TEXT,
  credits_spent  INT NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 按用户查历史 / 最新任务
CREATE INDEX IF NOT EXISTS idx_spokesperson_jobs_user
  ON spokesperson_jobs (user_id, created_at DESC);
