-- ───────────────────────────────────────────────────────────────────────────
-- 0010_agent_runs.sql
-- 智能体模式 (Agent Mode) 运行记录表 — 一次 plan→act→observe 循环的 append-only 状态。
--
-- 运行方式：Supabase 控制台 → SQL Editor → 粘贴执行（幂等，可重复运行），
--          或自托管 PG：psql "$DATABASE_URL" -f supabase/migrations/0010_agent_runs.sql
--          （本项目已从 Supabase 迁移到自托管 PostgreSQL —— 数据层走 src/lib/pg.ts getPool()。）
--
-- 设计：
--   · 一个 run = 一行 header（goal / plan / status / budget）+ 一个 append-only
--     steps jsonb 数组。每步产物（imageUrls / videoUrl / sections）都进 steps，
--     避免每加一个字段就改表 —— 与 spokesperson_jobs（0009）相同的 jsonb 思路。
--   · 持久化让 run 能跨 SSE 重连恢复（?runId= 重放 steps[]），并扛住 Vercel 60s 上限。
--   · user_id 与 engintel_uid / credits 体系对齐（TEXT），与 spokesperson_jobs 一致。
--   · budget 存进 jsonb（maxSteps / maxCredits / spentCredits / stepCount）—— 硬上限
--     由服务端 loop 每一轮强制，模型不能越过。
-- 鉴权全部在 API route 层（/api/agent/* 经 src/proxy.ts 守卫），前端不直接查库，故无需 RLS。
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS agent_runs (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        TEXT NOT NULL,                       -- 与 engintel_uid / credits 对齐
  goal           TEXT NOT NULL,                       -- 用户原始高层目标
  status         TEXT NOT NULL DEFAULT 'planning',    -- planning|running|paused|stopped|done|failed
  plan           JSONB NOT NULL DEFAULT '[]'::jsonb,  -- planner 输出的人类可读步骤列表 string[]
  steps          JSONB NOT NULL DEFAULT '[]'::jsonb,  -- append-only AgentStep[]（含每步产物）
  budget         JSONB NOT NULL DEFAULT '{}'::jsonb,  -- { maxSteps, maxCredits, spentCredits, stepCount }
  stop_requested BOOLEAN NOT NULL DEFAULT false,      -- 停止按钮置 true；loop 每轮顶端检查
  error          TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 按用户查历史 / 最新运行
CREATE INDEX IF NOT EXISTS idx_agent_runs_user
  ON agent_runs (user_id, created_at DESC);
