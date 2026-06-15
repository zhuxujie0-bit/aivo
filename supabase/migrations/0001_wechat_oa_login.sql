-- ───────────────────────────────────────────────────────────────────────────
-- 0001_wechat_oa_login.sql
-- 微信公众号扫码登录 + 手机验证码绑定 — 数据库 schema
--
-- 运行方式：Supabase 控制台 → SQL Editor → 粘贴执行（幂等，可重复运行）。
-- 设计依据：.team/design-specs/wechat-oa-login.md + auth-user-system.md
--
-- 身份模型：openid 为微信用户主键；phone 唯一但可空（微信优先用户首登时为空，
-- 绑定后填入）。纯短信用户 openid 为空、phone 非空。两条路径共用同一张 users 表。
-- ───────────────────────────────────────────────────────────────────────────

-- 1) users —— 若不存在则建（兼容已有短信 WIP：用 IF NOT EXISTS + 逐列 ADD）
CREATE TABLE IF NOT EXISTS users (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  phone       VARCHAR(20),                       -- 可空：微信首登未绑定时为 NULL
  openid      VARCHAR(64),                       -- 微信公众号 openid（每个 OA 唯一）
  unionid     VARCHAR(64),                       -- 微信开放平台 unionid（跨应用，可空）
  nickname    VARCHAR(50)  DEFAULT '',
  avatar_url  TEXT         DEFAULT '',
  bio         TEXT         DEFAULT '',
  created_at  TIMESTAMPTZ  DEFAULT NOW(),
  updated_at  TIMESTAMPTZ  DEFAULT NOW()
);

-- 1a) 兼容已存在的 users 表：补列（幂等）
ALTER TABLE users ADD COLUMN IF NOT EXISTS openid     VARCHAR(64);
ALTER TABLE users ADD COLUMN IF NOT EXISTS unionid    VARCHAR(64);
ALTER TABLE users ADD COLUMN IF NOT EXISTS nickname   VARCHAR(50) DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT        DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS bio        TEXT        DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- 1b) phone 必须可空（微信首登时还没绑定手机号）。若历史是 NOT NULL 则放开。
ALTER TABLE users ALTER COLUMN phone DROP NOT NULL;

-- 1c) 唯一约束：phone 唯一（允许多个 NULL）、openid 唯一（允许多个 NULL）。
--     用 partial unique index，NULL 不参与唯一性，符合两路径并存。
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_phone  ON users (phone)  WHERE phone  IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_openid ON users (openid) WHERE openid IS NOT NULL;

-- 2) sms_codes —— 手机验证码（首登绑定手机号复用此表；纯短信登录也用它）
CREATE TABLE IF NOT EXISTS sms_codes (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  phone       VARCHAR(20)  NOT NULL,
  code        VARCHAR(6)   NOT NULL,
  expires_at  TIMESTAMPTZ  NOT NULL,
  used        BOOLEAN      DEFAULT FALSE,
  created_at  TIMESTAMPTZ  DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sms_codes_phone      ON sms_codes (phone);
CREATE INDEX IF NOT EXISTS idx_sms_codes_phone_code ON sms_codes (phone, code);

-- 3) wechat_login_scenes —— 扫码登录会话（scene ↔ openid ↔ 登录态）
--    前端创建 scene → 展示二维码 → 用户扫码关注 → 回调写 openid + status=authorized
--    → 前端轮询 status 命中 authorized → 置 cookie 登录 → status=consumed。
CREATE TABLE IF NOT EXISTS wechat_login_scenes (
  scene       VARCHAR(64)  PRIMARY KEY,          -- 如 login_<uuid>
  status      VARCHAR(16)  NOT NULL DEFAULT 'pending',  -- pending|scanned|authorized|consumed|expired
  openid      VARCHAR(64),                       -- 回调写入
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  is_new_user BOOLEAN      DEFAULT FALSE,         -- 回调判定：true → 前端强制绑手机号
  created_at  TIMESTAMPTZ  DEFAULT NOW(),
  expires_at  TIMESTAMPTZ  NOT NULL              -- 建议 +5min；轮询/回调判过期
);
CREATE INDEX IF NOT EXISTS idx_wx_scenes_status     ON wechat_login_scenes (status);
CREATE INDEX IF NOT EXISTS idx_wx_scenes_expires_at ON wechat_login_scenes (expires_at);

-- 4) wechat_tokens —— 可选：跨 serverless 实例共享 access_token 缓存
--    （MVP 可省略，用进程内缓存；多实例下建议持久化以省 token 调用）
CREATE TABLE IF NOT EXISTS wechat_tokens (
  key         VARCHAR(32)  PRIMARY KEY,          -- 'stable_token'
  token       TEXT         NOT NULL,
  expires_at  TIMESTAMPTZ  NOT NULL
);

-- 5) updated_at 自动维护（users）
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ───────────────────────────────────────────────────────────────────────────
-- 鉴权全部在 API route（service_role key）层处理，前端不直接查 Supabase，
-- 故无需 RLS 策略。后续支付/算力 schema 见 payment-credits-system.md（押后）。
-- ───────────────────────────────────────────────────────────────────────────
