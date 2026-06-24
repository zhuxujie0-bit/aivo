-- 官网 /official「了解产品」线索收集表
-- ---------------------------------------------------------------------------
-- 由公开接口 POST /api/official/lead 写入（src/app/api/official/lead/route.ts）。
-- 在 VPS 的 PostgreSQL（与应用 DATABASE_URL 指向的同一库）执行一次即可。
--
--   psql "$DATABASE_URL" -f sql/official_leads.sql
--
-- 字段对应表单：姓名 / 手机 / 公司 / 职位 / 公司行业 / 企业邮箱(选填) / 企业主管业务。
-- user_agent、referer 由服务端记录，便于来源分析；created_at 服务端默认 now()。

CREATE TABLE IF NOT EXISTS official_leads (
  id          BIGSERIAL   PRIMARY KEY,
  name        TEXT        NOT NULL,           -- 姓名
  phone       TEXT        NOT NULL,           -- 手机
  company     TEXT        NOT NULL,           -- 公司
  title       TEXT        NOT NULL,           -- 职位
  industry    TEXT        NOT NULL,           -- 公司行业
  email       TEXT,                           -- 企业邮箱（选填）
  need        TEXT        NOT NULL,           -- 企业主管业务 / 需求
  user_agent  TEXT,                           -- 提交时 UA（服务端记录）
  referer     TEXT,                           -- 来源页（服务端记录）
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 按时间倒序查最新线索
CREATE INDEX IF NOT EXISTS idx_official_leads_created_at ON official_leads (created_at DESC);
