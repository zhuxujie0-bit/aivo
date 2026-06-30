-- 0014_enterprise_plan_packages.sql
-- Adds the two purchasable enterprise tiers (团队版 / 旗舰团队) to the `plan` catalog
-- so the WalletPanel「企业版」tab can drive the same Alipay checkout as 个人订阅 / 算力包.
-- 「定制企业」stays contact-only (企业微信 QR), so it is intentionally NOT inserted here.
--
-- Credits are a ONE-TIME lump sum granted at purchase (credit_order). The card copy reads
-- "X 算力/月" on an annual (/年) plan, so the granted amount is the annual total = 12 × monthly:
--   团队版   20,000/月 × 12 = 240,000
--   旗舰团队 80,000/月 × 12 = 960,000
-- Prices match the card: 团队版 ¥2,980/年 (298000 fen), 旗舰团队 ¥12,800/年 (1280000 fen).
--
-- Idempotent: safe to re-run. Requires package_type column from 0003.

INSERT INTO credit_packages (title, package_type, price_fen, credits, sort, active)
SELECT v.title, v.package_type, v.price_fen, v.credits, v.sort, TRUE
FROM (VALUES
  ('团队版',   'plan', 298000,  240000, 14),
  ('旗舰团队', 'plan', 1280000, 960000, 15)
) AS v(title, package_type, price_fen, credits, sort)
WHERE NOT EXISTS (
  SELECT 1 FROM credit_packages p
  WHERE p.title = v.title AND p.package_type = v.package_type
);

UPDATE credit_packages
SET package_type = 'plan',
    price_fen = v.price_fen,
    credits = v.credits,
    sort = v.sort,
    active = TRUE
FROM (VALUES
  ('团队版',   298000,  240000, 14),
  ('旗舰团队', 1280000, 960000, 15)
) AS v(title, price_fen, credits, sort)
WHERE credit_packages.title = v.title;
