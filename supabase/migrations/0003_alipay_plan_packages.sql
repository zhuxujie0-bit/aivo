-- 0003_alipay_plan_packages.sql
-- Existing DBs may already have the original 0002_alipay_credits.sql without package_type.
-- Run this once before Alipay sandbox verification for VIP plan purchases.

ALTER TABLE credit_packages
  ADD COLUMN IF NOT EXISTS package_type VARCHAR(10) NOT NULL DEFAULT 'topup';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'credit_packages_package_type_check'
  ) THEN
    ALTER TABLE credit_packages
      ADD CONSTRAINT credit_packages_package_type_check
      CHECK (package_type IN ('topup','plan'));
  END IF;
END $$;

UPDATE credit_packages
SET package_type = 'topup'
WHERE package_type IS NULL;

INSERT INTO credit_packages (title, package_type, price_fen, credits, sort, active)
SELECT v.title, v.package_type, v.price_fen, v.credits, v.sort, TRUE
FROM (VALUES
  ('基础版', 'plan', 198000, 25000, 11),
  ('专业版', 'plan', 498000, 65500, 12),
  ('旗舰版', 'plan', 998000, 144600, 13)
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
  ('基础版', 198000, 25000, 11),
  ('专业版', 498000, 65500, 12),
  ('旗舰版', 998000, 144600, 13)
) AS v(title, price_fen, credits, sort)
WHERE credit_packages.title = v.title;
