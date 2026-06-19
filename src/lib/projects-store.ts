// projects-store — server-side, per-user persistence of "projects" (one creative
// conversation: chat messages + selected image/video + infinite-canvas snapshot).
//
// Replaces the browser-localStorage store (src/lib/projects.ts), which lost
// everything on a new browser/device/incognito. On the multi-user platform a
// project must live SERVER-side and be scoped to the account, so it follows the
// user across devices.
//
// Modeled on generated-assets.ts / spokesperson-jobs.ts:
//   · PG via getPool() (the self-hosted Aliyun PG).
//   · Fail-soft — every helper returns []/null/no-op (with a server log) when the
//     pool is unconfigured (DATABASE_URL unset) OR the query errors, so the app
//     degrades instead of 500-ing.
//   · All queries parameterised; the `data` jsonb is written as a ::jsonb-cast
//     string; TIMESTAMPTZ reads are coerced to epoch-ms so the API returns the
//     same `{updatedAt,createdAt}` shape the old localStorage store exposed.
//   · OWNER-SCOPED everywhere: get/delete/setFavorite filter `user_id = $userId`,
//     and the upsert's ON CONFLICT update is guarded `WHERE projects.user_id =
//     $userId` so a forged/guessed id can neither read, overwrite, nor delete
//     another user's project.

import { getPool } from "@/lib/pg";

// Card metadata (no heavy `data` blob) — matches the old ProjectMeta shape.
export interface ProjectMeta {
  id: string;
  title: string;
  thumbnail: string;
  favorite: boolean;
  updatedAt: number; // epoch ms (TIMESTAMPTZ → ms for UI compatibility)
  createdAt: number; // epoch ms
}

// The full conversation blob stored in the `data` jsonb column.
export interface ProjectData {
  messages: unknown[];
  selectedImage: string | null;
  selectedVideo: string | null;
  canvas: { items: unknown[]; offset: { x: number; y: number }; zoom: number } | null;
}

// What getProject returns when opening one project.
export interface ProjectFull {
  data: ProjectData;
  title: string;
  thumbnail: string;
  favorite: boolean;
}

// Partial upsert payload (every field optional — PUT writes only what it sends).
export interface SaveProjectPatch {
  title?: string;
  thumbnail?: string;
  data?: ProjectData;
  favorite?: boolean;
}

// pg returns TIMESTAMPTZ as a string (or Date). Coerce to epoch ms; 0 on miss.
function toMs(v: unknown): number {
  if (v instanceof Date) return v.getTime();
  if (typeof v === "string") {
    const t = Date.parse(v);
    return Number.isNaN(t) ? 0 : t;
  }
  if (typeof v === "number") return v;
  return 0;
}

function toMeta(row: Record<string, unknown>): ProjectMeta {
  return {
    id: String(row.id),
    title: typeof row.title === "string" ? row.title : "",
    thumbnail: typeof row.thumbnail === "string" ? row.thumbnail : "",
    favorite: Boolean(row.favorite),
    updatedAt: toMs(row.updated_at),
    createdAt: toMs(row.created_at),
  };
}

const META_COLUMNS = "id, title, thumbnail, favorite, created_at, updated_at";

/** A user's projects (card metadata only), newest-updated first. */
export async function listProjects(userId: string): Promise<ProjectMeta[]> {
  const pool = getPool();
  if (!pool || !userId) return [];
  try {
    const { rows } = await pool.query(
      `SELECT ${META_COLUMNS} FROM projects
         WHERE user_id = $1
       ORDER BY updated_at DESC`,
      [userId],
    );
    return rows.map((r) => toMeta(r as Record<string, unknown>));
  } catch (err) {
    console.error("[projects] listProjects failed:", String(err));
    return [];
  }
}

/**
 * One project's full blob — OWNER-SCOPED (must match user_id, else null). This is
 * the越权 guard: a guessed/forged id belonging to someone else returns null, not
 * their conversation.
 */
export async function getProject(userId: string, id: string): Promise<ProjectFull | null> {
  const pool = getPool();
  if (!pool || !userId || !id) return null;
  try {
    const { rows } = await pool.query(
      `SELECT data, title, thumbnail, favorite FROM projects
         WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
    const row = rows[0] as Record<string, unknown> | undefined;
    if (!row) return null;
    // pg parses jsonb to a JS object already; guard non-objects.
    const data = (row.data && typeof row.data === "object" ? row.data : {}) as ProjectData;
    return {
      data,
      title: typeof row.title === "string" ? row.title : "",
      thumbnail: typeof row.thumbnail === "string" ? row.thumbnail : "",
      favorite: Boolean(row.favorite),
    };
  } catch (err) {
    console.error("[projects] getProject failed:", String(err));
    return null;
  }
}

/**
 * Create-or-update a project (partial upsert). Only the patch keys provided are
 * written — on conflict, omitted columns keep their stored value via COALESCE so
 * a thumbnail-only save doesn't blank the title (and vice-versa).
 *
 * OWNER-SCOPED upsert: the ON CONFLICT update runs only `WHERE projects.user_id =
 * $userId`, so a PUT to an id already owned by ANOTHER user updates 0 rows and
 * returns null (no overwrite / no takeover). A brand-new id is inserted with this
 * user as owner. Returns the refreshed card metadata, or null (DB down / not
 * yours).
 */
export async function saveProject(
  userId: string,
  id: string,
  patch: SaveProjectPatch,
): Promise<ProjectMeta | null> {
  const pool = getPool();
  if (!pool || !userId || !id) return null;

  // For INSERT we need concrete values (table defaults via the empty-string /
  // {} / false fallbacks); for the UPDATE side we COALESCE on the EXCLUDED value
  // so a NULL "not provided" keeps the existing column. Pass NULL when a field is
  // absent so COALESCE picks the stored value.
  const titleParam = patch.title === undefined ? null : patch.title;
  const thumbParam = patch.thumbnail === undefined ? null : patch.thumbnail;
  const dataParam = patch.data === undefined ? null : JSON.stringify(patch.data);
  const favParam = patch.favorite === undefined ? null : patch.favorite;

  try {
    const { rows } = await pool.query(
      `INSERT INTO projects (id, user_id, title, thumbnail, data, favorite, created_at, updated_at)
         VALUES (
           $1, $2,
           COALESCE($3, ''),
           COALESCE($4, ''),
           COALESCE($5::jsonb, '{}'::jsonb),
           COALESCE($6, false),
           now(), now()
         )
       ON CONFLICT (id) DO UPDATE SET
           title     = COALESCE($3, projects.title),
           thumbnail = COALESCE($4, projects.thumbnail),
           data      = COALESCE($5::jsonb, projects.data),
           favorite  = COALESCE($6, projects.favorite),
           updated_at = now()
         WHERE projects.user_id = $2
       RETURNING ${META_COLUMNS}`,
      [id, userId, titleParam, thumbParam, dataParam, favParam],
    );
    const row = rows[0] as Record<string, unknown> | undefined;
    return row ? toMeta(row) : null;
  } catch (err) {
    console.error("[projects] saveProject failed:", String(err));
    return null;
  }
}

/** Delete one project — OWNER-SCOPED (only removes if it's this user's). */
export async function deleteProject(userId: string, id: string): Promise<boolean> {
  const pool = getPool();
  if (!pool || !userId || !id) return false;
  try {
    await pool.query(`DELETE FROM projects WHERE id = $1 AND user_id = $2`, [id, userId]);
    return true;
  } catch (err) {
    console.error("[projects] deleteProject failed:", String(err));
    return false;
  }
}

/**
 * Toggle a project's favorite flag — OWNER-SCOPED. Returns the refreshed card
 * metadata, or null (not yours / DB down). (Convenience wrapper over saveProject;
 * the API exposes favorite via PUT too.)
 */
export async function setFavorite(
  userId: string,
  id: string,
  favorite: boolean,
): Promise<ProjectMeta | null> {
  const pool = getPool();
  if (!pool || !userId || !id) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE projects SET favorite = $3, updated_at = now()
         WHERE id = $1 AND user_id = $2
       RETURNING ${META_COLUMNS}`,
      [id, userId, favorite],
    );
    const row = rows[0] as Record<string, unknown> | undefined;
    return row ? toMeta(row) : null;
  } catch (err) {
    console.error("[projects] setFavorite failed:", String(err));
    return null;
  }
}
