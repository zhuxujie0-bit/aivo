-- ───────────────────────────────────────────────────────────────────────────
-- 0006_admin_console.sql
-- 企业级后台管理控制台 (Admin Console) — schema 支撑
--
-- 运行方式：Supabase 控制台 → SQL Editor 粘贴执行，或通过 Supabase MCP apply_migration。
-- 幂等：可重复运行（IF NOT EXISTS / ON CONFLICT DO NOTHING）。
--
-- 新增：
--   1) users.disabled          —— 封禁标记（登录路径校验，禁用用户不可登录）。
--   2) model_configs           —— 模型成本配置（可在后台编辑，生成路由读表 + 常量兜底）。
--   3) admin_audit_log         —— 后台每一次写操作的审计日志。
-- ───────────────────────────────────────────────────────────────────────────

-- 1) 用户封禁标记 ─────────────────────────────────────────────────────────────
ALTER TABLE users ADD COLUMN IF NOT EXISTS disabled BOOLEAN NOT NULL DEFAULT false;

-- 2) 模型成本配置 ─────────────────────────────────────────────────────────────
--    key 唯一；cost 为算力；enabled 控制是否可用；sort 控制展示顺序。
CREATE TABLE IF NOT EXISTS model_configs (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key        VARCHAR(64) NOT NULL UNIQUE,
  label      VARCHAR(120) NOT NULL,
  cost       INTEGER NOT NULL DEFAULT 0 CHECK (cost >= 0),
  enabled    BOOLEAN NOT NULL DEFAULT true,
  sort       INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 从 src/lib/credit-costs.ts 当前常量种子（与代码常量保持一致；改表后路由按表取值）。
INSERT INTO model_configs (key, label, cost, enabled, sort) VALUES
  ('expand-prompt',   '提示词/风格方案生成',             10, true, 5),
  ('image-generate',  '商品图生成 (GPT Image 2)',        20, true, 10),
  ('image-white-bg',  '白底图生成 (GPT Image 2)',        15, true, 20),
  ('detail-page',     '详情图 (每 section)',             15, true, 30),
  ('veo3-video',      'Veo3 视频生成',                  40, true, 40),
  ('seeddance-video', 'SeedDance 视频生成',             50, true, 50),
  ('cutout',          'AI 抠图',                        5,  true, 60),
  ('enhance',         'AI 增强',                        5,  true, 70),
  ('translate',       'AI 翻译',                        5,  true, 80),
  ('upscale',         'AI 高清放大',                     10, true, 90),
  ('inpaint',         'AI 局部重绘',                     10, true, 100),
  ('outpaint',        'AI 扩图',                        10, true, 110),
  ('text-removal',    'AI 文字消除',                     10, true, 120),
  ('recolor',         'AI 改色',                        10, true, 130),
  ('scene',           'AI 场景生成',                     10, true, 140),
  ('regenerate',      'AI 重新生成',                     30, true, 150)
ON CONFLICT (key) DO NOTHING;

-- 3) 后台审计日志 ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS admin_audit_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action      TEXT NOT NULL,           -- e.g. credit-adjust / user-ban / model-update
  target_type TEXT,                    -- user / model / package / api-key ...
  target_id   TEXT,                    -- 受影响实体 id
  detail      JSONB,                   -- 任意上下文（amount/reason/before/after…）
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_created_at ON admin_audit_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_target ON admin_audit_log(target_type, target_id);
