-- ───────────────────────────────────────────────────────────────────────────
-- 0004_phone_auth.sql
-- 手机验证码注册/登录 — 数据库 schema（真实短信链路）
--
-- 运行方式：Supabase 控制台 → SQL Editor → 粘贴执行（幂等，可重复运行）。
-- 设计依据：.team/design-specs/auth-user-system.md §一（users / sms_codes）。
--
-- 背景：线上 users 表目前为最小版（仅 id, credits — 由 0002 支付迁移建立），
--       缺 phone/nickname/avatar_url/bio。本迁移自给自足地补齐，且与 0001（微信）
--       兼容（均用 IF NOT EXISTS / ADD COLUMN IF NOT EXISTS / 局部唯一索引）。
--
-- 注意：全程不用 DO $$…$$ 代码块（历史上粘贴执行时易出错），
--       仅用 ALTER … IF NOT EXISTS / CREATE … IF NOT EXISTS / CREATE UNIQUE INDEX IF NOT EXISTS。
-- ───────────────────────────────────────────────────────────────────────────

-- 1) users —— 自给自足：不存在则建（带手机登录所需列）
CREATE TABLE IF NOT EXISTS users (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  phone       VARCHAR(20),                        -- 可空：注册前/微信首登未绑定时为 NULL
  nickname    VARCHAR(50)  DEFAULT '',
  avatar_url  TEXT         DEFAULT '',
  bio         TEXT         DEFAULT '',
  created_at  TIMESTAMPTZ  DEFAULT NOW(),
  updated_at  TIMESTAMPTZ  DEFAULT NOW()
);

-- 1a) 已存在的最小版 users 表（id, credits）：逐列补齐（幂等）
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone      VARCHAR(20);
ALTER TABLE users ADD COLUMN IF NOT EXISTS nickname   VARCHAR(50) DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT        DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS bio        TEXT        DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- 1b) phone 必须可空（与 0001 微信首登一致；若历史是 NOT NULL 则放开）。
ALTER TABLE users ALTER COLUMN phone DROP NOT NULL;

-- 1c) phone 局部唯一索引：phone 非空时唯一（允许多个 NULL，兼容微信未绑定用户）。
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_phone ON users (phone) WHERE phone IS NOT NULL;

-- 2) sms_codes —— 短信验证码（注册/登录共用）
CREATE TABLE IF NOT EXISTS sms_codes (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  phone       VARCHAR(20)  NOT NULL,
  code        VARCHAR(6)   NOT NULL,
  expires_at  TIMESTAMPTZ  NOT NULL,            -- 发送时 +5min
  used        BOOLEAN      DEFAULT FALSE,
  created_at  TIMESTAMPTZ  DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sms_codes_phone      ON sms_codes (phone);
CREATE INDEX IF NOT EXISTS idx_sms_codes_phone_code ON sms_codes (phone, code);

-- ───────────────────────────────────────────────────────────────────────────
-- 鉴权全部在 API route（service_role key）层处理，前端不直接查 Supabase，故无需 RLS。
-- ───────────────────────────────────────────────────────────────────────────
