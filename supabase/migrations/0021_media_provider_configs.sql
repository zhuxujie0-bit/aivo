-- ───────────────────────────────────────────────────────────────────────────
-- 0021_media_provider_configs.sql
-- 后台 AI 模型接入配置：图片工具箱 Seedream / 爆款视频 Kling Motion Control。
--
-- 只存 api_key_env：可以是环境变量名（FAL_KEY / ARK_API_KEY），也可以是后台
-- 粘贴的 literal key；应用侧返回列表时会掩码，绝不回显明文。
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS media_provider_configs (
  id          VARCHAR(80) PRIMARY KEY,
  label       VARCHAR(160) NOT NULL,
  use_case    VARCHAR(64) NOT NULL,
  provider    VARCHAR(40) NOT NULL,
  model       VARCHAR(180) NOT NULL,
  base_url    TEXT NOT NULL DEFAULT '',
  api_key_env TEXT NOT NULL DEFAULT 'FAL_KEY',
  enabled     BOOLEAN NOT NULL DEFAULT true,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_media_provider_configs_use_case_sort
  ON media_provider_configs(use_case ASC, sort_order ASC);

INSERT INTO media_provider_configs
  (id, label, use_case, provider, model, base_url, api_key_env, enabled, sort_order)
VALUES
  (
    'fal-seedream-v5-edit',
    '火山 Seedream 5.0 Pro 图片编辑（fal）',
    'ai-tool-image-edit',
    'fal',
    'bytedance/seedream/v5/pro/edit',
    '',
    'FAL_KEY',
    true,
    10
  ),
  (
    'openai-gpt-image-edit',
    'OpenAI GPT Image 编辑（fallback）',
    'ai-tool-image-edit',
    'openai',
    'gpt-image-2',
    'https://api.openai.com/v1',
    'OPENAI_IMAGE_API_KEY',
    true,
    90
  ),
  (
    'fal-kling-motion-control',
    'Kling 3.0 Motion Control（fal）',
    'video-motion-control',
    'fal',
    'fal-ai/kling-video/v3/standard/motion-control',
    '',
    'FAL_KEY',
    true,
    10
  ),
  (
    'heygen-image-video',
    'HeyGen 图片数字人',
    'digital-human-image',
    'heygen',
    'heygen-image',
    'https://api.heygen.com',
    'HEYGEN_API_KEY',
    true,
    10
  ),
  (
    'heygen-lipsync',
    'HeyGen 视频对口型',
    'digital-human-lipsync',
    'heygen',
    'heygen-lipsync',
    'https://api.heygen.com',
    'HEYGEN_API_KEY',
    true,
    10
  ),
  (
    'heygen-voice',
    'HeyGen 声音克隆 / TTS',
    'digital-human-voice',
    'heygen',
    'heygen-voice',
    'https://api.heygen.com',
    'HEYGEN_API_KEY',
    true,
    10
  ),
  (
    'heygen-ai-clipping',
    'HeyGen AI 切片',
    'ai-clipping',
    'heygen',
    'heygen-clip',
    'https://api.heygen.com',
    'HEYGEN_API_KEY',
    true,
    10
  )
ON CONFLICT (id) DO NOTHING;

ALTER TABLE media_provider_configs OWNER TO engintel;
