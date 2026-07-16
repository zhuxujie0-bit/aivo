-- ───────────────────────────────────────────────────────────────────────────
-- 0013_admin_llm_v2.sql
-- 后台 V2：LLM 提供商故障转移 + 提示词模板覆盖 — schema 支撑
--
-- ⚠️ 必须以数据库角色 `engintel` 身份执行（或执行后确保表 OWNER 为 engintel）。
--    已知生产问题：若表由 postgres 拥有，应用账号 "engintel" 会 permission denied。
--    因此本迁移末尾对每张新表显式 `ALTER TABLE ... OWNER TO engintel;`。
--    在 ECS 上：  psql "$DATABASE_URL" -f 0013_admin_llm_v2.sql   （连接串里的用户即 engintel）
--    勿由本仓库的 agent 自动执行迁移；交由 Winston 手动 apply。
--
-- 幂等：可重复运行（CREATE TABLE IF NOT EXISTS / ON CONFLICT DO NOTHING）。
--
-- 新增：
--   1) llm_providers     —— 有序的 OpenAI 兼容提供商列表；按 sort_order 故障转移。
--                           只存放 api_key_env（环境变量名），绝不存放明文密钥。
--   2) prompt_overrides  —— 平台/市场/详情图等提示词块的运行时覆盖（默认仍来自代码）。
-- ───────────────────────────────────────────────────────────────────────────

-- 1) LLM 提供商 ───────────────────────────────────────────────────────────────
--    id 唯一（如 'deepseek'）；base_url + model 指定 OpenAI 兼容端点；
--    api_key_env 是持有密钥的环境变量名（不是密钥本身）；
--    enabled 控制是否参与；sort_order 升序 = 优先尝试顺序。
CREATE TABLE IF NOT EXISTS llm_providers (
  id          VARCHAR(64) PRIMARY KEY,
  label       VARCHAR(120) NOT NULL,
  base_url    TEXT NOT NULL DEFAULT '',
  model       VARCHAR(120) NOT NULL,
  api_key_env VARCHAR(120) NOT NULL DEFAULT 'OPENAI_API_KEY',
  enabled     BOOLEAN NOT NULL DEFAULT true,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_llm_providers_sort ON llm_providers(sort_order ASC);

-- 种子：OpenAI 作为 order 1（复用 OPENAI_API_KEY 环境变量）。与
-- src/lib/llm-config.ts 的 SEED_PROVIDERS 保持一致。
INSERT INTO llm_providers (id, label, base_url, model, api_key_env, enabled, sort_order) VALUES
  ('openai-local', 'OpenAI Local', 'https://api.openai.com/v1', 'gpt-4o-mini', 'OPENAI_API_KEY', true, 1)
ON CONFLICT (id) DO NOTHING;

-- 2) 提示词模板覆盖 ───────────────────────────────────────────────────────────
--    (type, platform, lang) 寻址一个提示词块；value 为覆盖文本。
--    type ∈ platform-rule | market-rule | detail-format。
--    平台/市场名放 platform；lang 预留（''=默认）。唯一键防重复槽位。
CREATE TABLE IF NOT EXISTS prompt_overrides (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type       VARCHAR(40) NOT NULL,
  platform   VARCHAR(120) NOT NULL DEFAULT '',
  lang       VARCHAR(40) NOT NULL DEFAULT '',
  value      TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (type, platform, lang)
);

CREATE INDEX IF NOT EXISTS idx_prompt_overrides_key ON prompt_overrides(type, platform, lang);

-- 3) 表属主 ───────────────────────────────────────────────────────────────────
-- 已知生产问题修复：应用账号 engintel 需要是新表的属主，否则 permission denied。
-- 若迁移本身就是以 engintel 身份运行，这两行是 no-op；保留以确保属主正确。
ALTER TABLE llm_providers    OWNER TO engintel;
ALTER TABLE prompt_overrides OWNER TO engintel;
