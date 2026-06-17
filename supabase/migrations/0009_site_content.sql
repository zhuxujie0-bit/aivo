-- ───────────────────────────────────────────────────────────────────────────
-- 0009_site_content.sql
-- CMS 驱动的「引擎数智」官网 (/official) —— 内容配置存储。
--
-- 运行方式：Supabase 控制台 → SQL Editor 粘贴执行，或通过 Supabase MCP apply_migration。
-- 幂等：可重复运行（IF NOT EXISTS）。
--
-- 设计：整站内容是一份 JSON，存于单行（id='official', content jsonb）。后台
-- 「官网内容」编辑器写它；公开站点服务端读它渲染。代码层 fail-soft：表/行缺失
-- 时回退到 src/lib/site-content.ts 的 DEFAULT_SITE_CONTENT（HTML 原始内容），
-- 所以这条迁移未跑时官网仍正常显示种子内容（只是后台无法持久化）。
--
-- 注意 RLS：与 model_configs / admin_audit_log 一致，本表仅服务端 service-role
-- 访问（公开读经由 /api/site-content 服务端代理，写经 /api/admin/site-content +
-- requireAdmin）。沿用现有「内部表不开 RLS」约定。生产若全量启用 RLS，请为
-- service_role 留 policy（service-role 默认绕过 RLS）。
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS site_content (
  id         TEXT PRIMARY KEY,          -- 配置键，目前固定 'official'
  content    JSONB NOT NULL,            -- 整站内容（见 SiteContent 类型）
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 不在 SQL 里种子 content —— 种子定义在代码 (DEFAULT_SITE_CONTENT)，第一次后台
-- 保存时才写行。这样「迁移已跑、后台未保存」也能显示完整默认内容（代码兜底）。
