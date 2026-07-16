-- 0024_llm_provider_openai_default.sql
-- 修复旧默认值：LLM 主服务商应从数据库读取为 OpenAI，而不是历史 seed 的 DeepSeek。

INSERT INTO llm_providers (id, label, base_url, model, api_key_env, enabled, sort_order)
VALUES ('openai-local', 'OpenAI Local', 'https://api.openai.com/v1', 'gpt-4o-mini', 'OPENAI_API_KEY', true, 1)
ON CONFLICT (id) DO UPDATE SET
  label = EXCLUDED.label,
  base_url = EXCLUDED.base_url,
  model = EXCLUDED.model,
  api_key_env = EXCLUDED.api_key_env,
  enabled = EXCLUDED.enabled,
  sort_order = LEAST(llm_providers.sort_order, EXCLUDED.sort_order);

DELETE FROM llm_providers
WHERE id = 'deepseek'
  AND base_url = 'https://api.deepseek.com'
  AND model = 'deepseek-v4-pro'
  AND api_key_env = 'OPENAI_API_KEY';
