INSERT INTO media_provider_configs
  (id, label, use_case, provider, model, base_url, api_key_env, enabled, sort_order)
VALUES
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
