-- 0014_monthly_plan_packages.sql
-- 月付订阅套餐 + 修正「基础版」年付价格。
--
-- 背景:库内 基础版(plan)价格为 198000 分(¥1,980),但前端展示 ¥980 → 买家看到 ¥980、
-- 实扣 ¥1,980 的不一致。经确认 ¥980 为准,这里校正为 98000 分。
--
-- 月付定价(= 年付 ÷ 12 × ~1.225,四舍五入到营销价;算力按月发放):
--   基础版-月  ¥99  / 2,000 算力/月
--   专业版-月  ¥499 / 5,500 算力/月
--   旗舰版-月  ¥999 / 12,000 算力/月
-- 前端按「<名>-月」标题匹配该套餐的 packageId 下单;金额/算力一律以库为准。
-- 企业版(团队/旗舰团队/定制)走「联系咨询」,无需下单套餐,故不在此创建。
--
-- 幂等:可重复执行,不会重复插入或覆盖错误值。

-- ① 校正年付「基础版」:198000(¥1,980)→ 98000(¥980),与前端展示一致。
UPDATE credit_packages
SET price_fen = 98000
WHERE title = '基础版' AND package_type = 'plan' AND price_fen = 198000;

-- ② 新增 3 个月付套餐(不存在才插)。
INSERT INTO credit_packages (title, package_type, price_fen, credits, sort, active)
SELECT v.title, v.package_type, v.price_fen, v.credits, v.sort, TRUE
FROM (VALUES
  ('基础版-月', 'plan', 9900, 2000, 21),
  ('专业版-月', 'plan', 49900, 5500, 22),
  ('旗舰版-月', 'plan', 99900, 12000, 23)
) AS v(title, package_type, price_fen, credits, sort)
WHERE NOT EXISTS (
  SELECT 1 FROM credit_packages p
  WHERE p.title = v.title AND p.package_type = v.package_type
);

-- ③ 已存在则校正价格/算力/排序(幂等)。
UPDATE credit_packages
SET package_type = 'plan',
    price_fen = v.price_fen,
    credits = v.credits,
    sort = v.sort,
    active = TRUE
FROM (VALUES
  ('基础版-月', 9900, 2000, 21),
  ('专业版-月', 49900, 5500, 22),
  ('旗舰版-月', 99900, 12000, 23)
) AS v(title, price_fen, credits, sort)
WHERE credit_packages.title = v.title;
