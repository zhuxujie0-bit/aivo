-- ───────────────────────────────────────────────────────────────────────────
-- 0008_user_avatar.sql
-- 用户头像 — users.avatar_url（个人中心可改 / 侧栏同步）
--
-- 运行方式：Supabase 控制台 → SQL Editor → 粘贴执行（幂等，可重复运行）。
--
-- 背景：avatar_url 在 0004_phone_auth 中已随手机登录 schema 引入，但在一次
--       TypeScript 合并中从 UserRecord 被丢掉。此迁移仅做幂等补列，确保任何
--       环境（包括从未跑过 0004 的）都拥有该列。可重复安全运行。
--       （已通过 Supabase MCP apply_migration 应用到生产 btaxrkljkjlzykzryoep。）
--
-- 注意：不用 DO $$…$$ 代码块（历史粘贴执行易错），仅用 ADD COLUMN IF NOT EXISTS。
-- ───────────────────────────────────────────────────────────────────────────

ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT DEFAULT '';

-- ───────────────────────────────────────────────────────────────────────────
-- 鉴权全部在 API route（service_role key）层处理，前端不直接查 Supabase，故无需 RLS。
-- 头像 URL 仅允许 (a) 预设头像路径 /avatars/preset-NN.png 或 (b) /api/upload 返回
-- 的 fal CDN URL —— 校验在 PUT /api/user/me 内完成（拒绝任意外链）。
-- ───────────────────────────────────────────────────────────────────────────
