-- 0011_projects.sql — server-side, per-user project persistence.
--
-- A "project" is one creative conversation (chat messages + selected image/video
-- + infinite-canvas snapshot). Previously stored in browser localStorage
-- (src/lib/projects.ts) → lost on a new browser/device/incognito. Multi-user
-- platform needs these server-side and scoped to the account.
--
-- Idempotent (CREATE TABLE/INDEX IF NOT EXISTS) so re-running the migration is a
-- no-op. Purely additive — no existing table touched.

CREATE TABLE IF NOT EXISTS projects (
  id          TEXT PRIMARY KEY,                  -- 客户端 newProjectId() 形如 p_xxx
  user_id     TEXT NOT NULL,
  title       TEXT NOT NULL DEFAULT '',
  thumbnail   TEXT NOT NULL DEFAULT '',
  data        JSONB NOT NULL DEFAULT '{}'::jsonb, -- {messages, selectedImage, selectedVideo, canvas}
  favorite    BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_projects_user ON projects (user_id, updated_at DESC);
