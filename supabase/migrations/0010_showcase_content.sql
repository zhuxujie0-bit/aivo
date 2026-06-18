-- ───────────────────────────────────────────────────────────────────────────
-- 0010_showcase_content.sql
-- CMS 驱动的「创意」页瀑布流画廊 (/agent/create 的 MasonryShowcase) —— 卡片存储。
--
-- 运行方式：在生产 PG（Aliyun ECS 本地 PostgreSQL）执行；或 Supabase 控制台 →
-- SQL Editor 粘贴执行 / Supabase MCP apply_migration。
-- 幂等：可重复运行（IF NOT EXISTS）。
--
-- 设计：整组画廊卡片是一份 JSON，存于单行（id='default', content jsonb，形如
-- {"cards":[{src,ratio,caption?,video?}, ...]}）。后台「展示画廊」编辑器写它；
-- 创意页客户端经 /api/showcase 读它渲染。代码层 fail-soft：表/行缺失时回退到
-- src/lib/showcase-content.ts 的 DEFAULT_SHOWCASE（组件原硬编码卡片），所以这条
-- 迁移未跑时画廊仍正常显示种子内容（只是后台无法持久化）。
--
-- 注意 RLS：与 site_content / model_configs / admin_audit_log 一致，本表仅服务端
-- 访问（公开读经由 /api/showcase 服务端代理，写经 /api/admin/showcase +
-- requireAdmin）。沿用现有「内部表不开 RLS」约定。生产若全量启用 RLS，请为
-- service_role 留 policy（service-role 默认绕过 RLS）。
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS showcase_content (
  id         TEXT PRIMARY KEY,          -- 配置键，目前固定 'default'
  content    JSONB NOT NULL,            -- {cards: ShowcaseCard[]}（见 ShowcaseCard 类型）
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 不在 SQL 里种子 content —— 种子定义在代码 (DEFAULT_SHOWCASE)，第一次后台
-- 保存时才写行。这样「迁移已跑、后台未保存」也能显示完整默认卡片（代码兜底）。
