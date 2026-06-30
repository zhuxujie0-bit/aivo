-- 0015_retire_experience_pack.sql
-- 体验包（¥9.90）下线：从目录隐藏并禁止下单。前端已过滤展示，这里是后端兜底
-- （目录接口 /api/payment/packages 只返回 active=true 的套餐）。幂等，安全重跑。

UPDATE credit_packages
SET active = FALSE
WHERE title = '体验包' AND package_type = 'topup';
