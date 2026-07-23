-- Use GPT-5.5 for the shared text-generation provider.
-- Preserve any existing operator-configured key, ordering, and enabled state.

INSERT INTO llm_providers (id, label, base_url, model, api_key_env, enabled, sort_order)
VALUES ('openai-local', 'OpenAI Local', 'https://api.openai.com/v1', 'gpt-5.5', 'OPENAI_API_KEY', true, 1)
ON CONFLICT (id) DO UPDATE SET
  model = EXCLUDED.model;
