-- 0015_enterprise_plan_packages.sql
-- 企业版套餐(团队版 / 旗舰团队)首次落库 —— 之前前端把它们做成「可下单」,但库里没有
-- 对应 type=plan 套餐,导致下单不可用。这里补齐年付 + 月付各档。定制企业走「联系咨询」,
-- 不建套餐。
--
-- 算力模型(经确认):月付发放「每月额度」,年付一次性发放 12×(全年额度)。
--   团队版:      年付 ¥2,980 → 240,000 算力(=20,000×12) · 月付 ¥299 → 20,000 算力
--   旗舰团队:    年付 ¥12,800 → 960,000 算力(=80,000×12) · 月付 ¥1,299 → 80,000 算力
-- 前端按 title 匹配:年付「团队版」/月付「团队版-月」。
--
-- 幂等:可重复执行。

INSERT INTO credit_packages (title, package_type, price_fen, credits, sort, active)
SELECT v.title, v.package_type, v.price_fen, v.credits, v.sort, TRUE
FROM (VALUES
  ('团队版',      'plan', 298000,  240000, 31),
  ('旗舰团队',    'plan', 1280000, 960000, 32),
  ('团队版-月',   'plan', 29900,   20000,  33),
  ('旗舰团队-月', 'plan', 129900,  80000,  34)
) AS v(title, package_type, price_fen, credits, sort)
WHERE NOT EXISTS (
  SELECT 1 FROM credit_packages p
  WHERE p.title = v.title AND p.package_type = v.package_type
);

-- 已存在则校正价格/算力/排序(幂等)。
UPDATE credit_packages
SET package_type = 'plan',
    price_fen = v.price_fen,
    credits = v.credits,
    sort = v.sort,
    active = TRUE
FROM (VALUES
  ('团队版',      298000,  240000, 31),
  ('旗舰团队',    1280000, 960000, 32),
  ('团队版-月',   29900,   20000,  33),
  ('旗舰团队-月', 129900,  80000,  34)
) AS v(title, price_fen, credits, sort)
WHERE credit_packages.title = v.title;
