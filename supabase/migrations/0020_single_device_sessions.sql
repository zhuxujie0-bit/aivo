-- 普通用户单设备登录：每次新登录覆盖 users.active_session_id，旧设备后续请求失效。
-- IP / UA 仅作审计，不参与强制判断。

ALTER TABLE users ADD COLUMN IF NOT EXISTS active_session_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS active_session_issued_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS active_session_user_agent TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS active_session_ip TEXT;

CREATE TABLE IF NOT EXISTS access_sessions (
  account_key               TEXT        PRIMARY KEY,
  active_session_id         TEXT        NOT NULL,
  active_session_issued_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  active_session_user_agent TEXT,
  active_session_ip         TEXT
);
