-- 0016_two_stage_image_costs.sql
-- Align image billing with the two-stage user flow:
--   1) Generate prompt/style options: 10 credits once.
--   2) Generate final images: 20 credits per image, so 5 platform main images ≈ 100.

INSERT INTO model_configs (key, label, cost, enabled, sort) VALUES
  ('expand-prompt',  '提示词/风格方案生成',      10, true, 5),
  ('image-generate', '商品图生成 (GPT Image 2)', 20, true, 10)
ON CONFLICT (key) DO UPDATE SET
  label = EXCLUDED.label,
  cost = EXCLUDED.cost,
  enabled = EXCLUDED.enabled,
  sort = EXCLUDED.sort;
