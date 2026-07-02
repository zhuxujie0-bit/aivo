-- 0019_test_plan_package.sql
-- Dev/payment verification package: ¥1 plan for real QR-code payment testing.
-- Because it is a plan package, referral settlement applies:
-- inviter gets 20% cash commission, invitee gets 10% extra credits.

INSERT INTO credit_packages (title, package_type, price_fen, credits, sort, active)
VALUES ('测试套餐', 'plan', 100, 100, 10, TRUE)
ON CONFLICT DO NOTHING;

UPDATE credit_packages
SET package_type = 'plan',
    price_fen = 100,
    credits = 100,
    sort = 10,
    active = TRUE
WHERE title = '测试套餐';
