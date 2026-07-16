// generated_assets data-access layer — user-scoped persistence of every image /
// video generation, so a result is NEVER lost when the user leaves the page.
//
// The fix's core: once a job is submitted to fal / Ark the result is obtainable,
// so we persist it SERVER-side rather than relying on the client (a closed SSE
// stream or stopped poll). Flow:
//   image  (sync route): createPending → markDone inline once fal returns.
//   video  (async)     : createPending at submit; markDone when captured by the
//                        client poll (/api/video-status) OR the background sweeper
//                        (src/instrumentation.ts) — whichever reaches it first.
//
// Fail-soft (mirrors spokesperson-jobs.ts / model-configs.ts): every helper
// returns null/[] (with a server log) when the pool is unconfigured
// (DATABASE_URL unset) or the query errors, so generation degrades to the legacy
// in-memory flow instead of 500-ing. All queries parameterised; jsonb written as
// ::jsonb-cast strings; BIGINT/INT reads coerced via Number().
//
// resolveUserId(req) is re-exported from credit-guard so callers resolve the
// owner the same way the charge does.

import { getPool } from "@/lib/pg";
import { resolveUserId } from "@/lib/credit-guard";
import { rehostAssetUrls } from "@/lib/object-storage";
import { proxify, proxifyAll } from "@/lib/media-proxy";
import type { Generation } from "@/lib/generations";

export { resolveUserId };

export type AssetKind = "image" | "video";
export type AssetStatus = "pending" | "done" | "failed";
export type AssetProvider = "fal" | "ark";

export interface GeneratedAsset {
  id: string;
  user_id: string | null;
  kind: AssetKind;
  provider: string | null;
  status: AssetStatus;
  request_id: string | null;
  model: string | null;
  cost: number;
  charge_ref: string | null;
  charge_reason: string | null;
  prompt_preview: string | null;
  urls: string[];
  thumbnail_url: string | null;
  context: string | null;
  meta: Record<string, unknown>;
  error: string | null;
  created_at: string;
  updated_at: string;
}

const COLUMNS =
  "id, user_id, kind, provider, status, request_id, model, cost, charge_ref, charge_reason, " +
  "prompt_preview, urls, thumbnail_url, context, meta, error, created_at, updated_at";

function normalize(row: Record<string, unknown> | null | undefined): GeneratedAsset | null {
  if (!row) return null;
  return {
    ...(row as unknown as GeneratedAsset),
    // pg returns INT/BIGINT as string — coerce the numeric column.
    cost: Number(row.cost ?? 0),
    // urls is jsonb; pg parses it to a JS array already, but guard non-arrays.
    urls: Array.isArray(row.urls) ? (row.urls as string[]) : [],
    meta: row.meta && typeof row.meta === "object" && !Array.isArray(row.meta)
      ? row.meta as Record<string, unknown>
      : {},
  };
}

export interface CreatePendingArgs {
  userId: string | null;
  kind: AssetKind;
  provider?: AssetProvider | string | null;
  requestId?: string | null;
  model?: string | null;
  cost?: number;
  chargeRef?: string | null;
  chargeReason?: string | null;
  promptPreview?: string | null;
  context?: string | null;
  meta?: Record<string, unknown>;
  // image sync path can pass urls straight in via markDone instead; optional here.
}

/**
 * Insert a row in `pending` state at submit time. Returns the row (with its id)
 * so the caller can markDone/markFailed it later, or null if the DB is down.
 */
export async function createPending(args: CreatePendingArgs): Promise<GeneratedAsset | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `INSERT INTO generated_assets
         (user_id, kind, provider, status, request_id, model, cost, charge_ref, charge_reason, prompt_preview, context, meta)
       VALUES ($1, $2, $3, 'pending', $4, $5, $6, $7, $8, $9, $10, $11::jsonb)
       RETURNING ${COLUMNS}`,
      [
        args.userId,
        args.kind,
        args.provider ?? null,
        args.requestId ?? null,
        args.model ?? null,
        Math.max(0, Math.floor(args.cost ?? 0)),
        args.chargeRef ?? null,
        args.chargeReason ?? null,
        args.promptPreview ?? null,
        args.context ?? null,
        JSON.stringify(args.meta ?? {}),
      ],
    );
    return normalize(rows[0] as Record<string, unknown>);
  } catch (err) {
    console.error("[generated_assets] createPending failed:", String(err));
    return null;
  }
}

/** Merge workflow metadata while an asset is pending. */
export async function updatePendingMeta(
  id: string,
  meta: Record<string, unknown>,
): Promise<GeneratedAsset | null> {
  const pool = getPool();
  if (!pool || !id) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE generated_assets
          SET meta = COALESCE(meta, '{}'::jsonb) || $2::jsonb, updated_at = now()
        WHERE id = $1 AND status = 'pending'
        RETURNING ${COLUMNS}`,
      [id, JSON.stringify(meta)],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (error) {
    console.error("[generated_assets] updatePendingMeta failed:", String(error));
    return null;
  }
}

/**
 * Transition pending → done with the result urls + a thumbnail. Status-guarded
 * (`WHERE status = 'pending'`) so the client poll and the background sweeper can
 * race safely: only the first one flips it, the loser's UPDATE matches 0 rows
 * and returns null. Idempotent + double-run safe.
 */
export async function markDone(
  id: string,
  urls: string[],
  opts?: { thumbnailUrl?: string },
): Promise<GeneratedAsset | null> {
  const pool = getPool();
  if (!pool) return null;
  const filtered = (urls || []).filter((u): u is string => typeof u === "string" && !!u);
  // Copy finished media into the user's own bucket (no-op + pass-through unless
  // OBJECT_STORAGE_* is configured). Deterministic keys keep the poll/sweeper
  // race idempotent. Never throws — falls back to the original urls.
  const { urls: clean, thumbnailUrl: thumb } = await rehostAssetUrls(id, filtered, opts?.thumbnailUrl);
  try {
    const { rows } = await pool.query(
      `UPDATE generated_assets
          SET status = 'done', urls = $2::jsonb, thumbnail_url = $3, error = NULL, updated_at = now()
        WHERE id = $1 AND status = 'pending'
        RETURNING ${COLUMNS}`,
      [id, JSON.stringify(clean), thumb],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (err) {
    console.error("[generated_assets] markDone failed:", String(err));
    return null;
  }
}

/**
 * Owner-scoped markDone for the client "I finished, here's the final (overlaid)
 * url" PATCH. Same status-guard as markDone, plus `user_id = $4` so a user can
 * only complete their OWN pending row (defence-in-depth against a forged
 * assetId). Returns null if it isn't theirs / not pending / DB down.
 */
export async function markDoneForUser(
  id: string,
  userId: string,
  urls: string[],
  opts?: { thumbnailUrl?: string },
): Promise<GeneratedAsset | null> {
  const pool = getPool();
  if (!pool || !userId) return null;
  const filtered = (urls || []).filter((u): u is string => typeof u === "string" && !!u);
  const { urls: clean, thumbnailUrl: thumb } = await rehostAssetUrls(id, filtered, opts?.thumbnailUrl);
  try {
    const { rows } = await pool.query(
      `UPDATE generated_assets
          SET status = 'done', urls = $2::jsonb, thumbnail_url = $3, error = NULL, updated_at = now()
        WHERE id = $1 AND status = 'pending' AND user_id = $4
        RETURNING ${COLUMNS}`,
      [id, JSON.stringify(clean), thumb, userId],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (err) {
    console.error("[generated_assets] markDoneForUser failed:", String(err));
    return null;
  }
}

/** Replace an already-completed asset after an owner-scoped local recomposition. */
export async function updateDoneAssetForUser(
  id: string,
  userId: string,
  urls: string[],
  meta: Record<string, unknown>,
  opts?: { thumbnailUrl?: string },
): Promise<GeneratedAsset | null> {
  const pool = getPool();
  if (!pool || !id || !userId) return null;
  const filtered = (urls || []).filter((url): url is string => typeof url === "string" && !!url);
  const chromaKeyUrl = typeof meta.chromaKeyUrl === "string" && meta.chromaKeyUrl
    ? meta.chromaKeyUrl
    : null;
  const rehostCandidates = chromaKeyUrl ? [...filtered, chromaKeyUrl] : filtered;
  const { urls: hosted, thumbnailUrl: thumb } = await rehostAssetUrls(id, rehostCandidates, opts?.thumbnailUrl);
  const clean = hosted.slice(0, filtered.length);
  const persistedMeta = chromaKeyUrl
    ? { ...meta, chromaKeyUrl: hosted[filtered.length] ?? chromaKeyUrl }
    : meta;
  try {
    const { rows } = await pool.query(
      `UPDATE generated_assets
          SET urls = $3::jsonb,
              thumbnail_url = COALESCE($4, thumbnail_url),
              meta = COALESCE(meta, '{}'::jsonb) || $5::jsonb,
              updated_at = now()
        WHERE id = $1 AND user_id = $2 AND status = 'done'
        RETURNING ${COLUMNS}`,
      [id, userId, JSON.stringify(clean), thumb, JSON.stringify(persistedMeta ?? {})],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (error) {
    console.error("[generated_assets] updateDoneAssetForUser failed:", String(error));
    return null;
  }
}

/**
 * Transition pending → failed with an error message. Status-guarded so it only
 * fires once (the caller refunds the charge only when this returns a row, so a
 * job can't be double-refunded by client-poll + sweeper).
 */
export async function markFailed(id: string, err: string): Promise<GeneratedAsset | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE generated_assets
          SET status = 'failed', error = $2, updated_at = now()
        WHERE id = $1 AND status = 'pending'
        RETURNING ${COLUMNS}`,
      [id, String(err).slice(0, 2000)],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (e) {
    console.error("[generated_assets] markFailed failed:", String(e));
    return null;
  }
}

/**
 * Pending jobs of a kind older than `olderThanSecs` (default 20s) — the sweeper's
 * worklist. Bounded LIMIT so one pass never fans out unboundedly. Ordered oldest-
 * first so the longest-abandoned jobs get captured first.
 */
export async function findPending(
  kind: AssetKind,
  olderThanSecs = 20,
  limit = 25,
): Promise<GeneratedAsset[]> {
  const pool = getPool();
  if (!pool) return [];
  try {
    const { rows } = await pool.query(
      `SELECT ${COLUMNS} FROM generated_assets
         WHERE status = 'pending'
           AND kind = $1
           AND request_id IS NOT NULL
           AND created_at < now() - ($2 || ' seconds')::interval
       ORDER BY created_at ASC
       LIMIT $3`,
      [kind, String(Math.max(0, Math.floor(olderThanSecs))), limit],
    );
    return rows.map((r) => normalize(r as Record<string, unknown>)!).filter(Boolean);
  } catch (err) {
    console.error("[generated_assets] findPending failed:", String(err));
    return [];
  }
}

/** Look up a single pending row by its provider request id (capture path). */
export async function findByRequestId(requestId: string): Promise<GeneratedAsset | null> {
  const pool = getPool();
  if (!pool || !requestId) return null;
  try {
    const { rows } = await pool.query(
      `SELECT ${COLUMNS} FROM generated_assets WHERE request_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [requestId],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (err) {
    console.error("[generated_assets] findByRequestId failed:", String(err));
    return null;
  }
}

/**
 * Owner-scoped single-row lookup by primary id. Used by the IMAGE resume poll
 * (/api/generate-status): image jobs have no provider request_id, so the client
 * holds the row's `id` (handed back via an SSE `pending` frame) and polls it on
 * return. `user_id = $2` (same defence-in-depth as markDoneForUser) so a user can
 * only read the status of their OWN job. Returns null if not theirs / DB down.
 */
export async function findByIdForUser(id: string, userId: string): Promise<GeneratedAsset | null> {
  const pool = getPool();
  if (!pool || !id || !userId) return null;
  try {
    const { rows } = await pool.query(
      `SELECT ${COLUMNS} FROM generated_assets WHERE id = $1 AND user_id = $2 LIMIT 1`,
      [id, userId],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (err) {
    console.error("[generated_assets] findByIdForUser failed:", String(err));
    return null;
  }
}

/** Server-side lookup by primary id. Only use from already-authenticated routes. */
export async function findById(id: string): Promise<GeneratedAsset | null> {
  const pool = getPool();
  if (!pool || !id) return null;
  try {
    const { rows } = await pool.query(
      `SELECT ${COLUMNS} FROM generated_assets WHERE id = $1 LIMIT 1`,
      [id],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (err) {
    console.error("[generated_assets] findById failed:", String(err));
    return null;
  }
}

/**
 * A user's own assets (history / 我的资产). User-scoped — this replaces the old
 * anon-key loadGenerations that returned the 50 newest with NO user filter (a
 * cross-user leak). Only `done` rows are returned; mapped to the legacy
 * `Generation` shape so the existing gallery UI renders unchanged.
 */
export async function listForUser(userId: string | null, limit = 50): Promise<Generation[]> {
  const pool = getPool();
  if (!pool || !userId) return [];
  try {
    const { rows } = await pool.query(
      `SELECT ${COLUMNS} FROM generated_assets
         WHERE user_id = $1 AND status = 'done'
       ORDER BY created_at DESC
       LIMIT $2`,
      [userId, limit],
    );
    return rows
      .map((r: Record<string, unknown>) => normalize(r))
      .filter((a: GeneratedAsset | null): a is GeneratedAsset => !!a)
      .flatMap(toGenerations);
  } catch (err) {
    console.error("[generated_assets] listForUser failed:", String(err));
    return [];
  }
}

/** Compact view of a job for the live Queue panel. */
export interface JobView {
  id: string;
  kind: AssetKind;
  status: AssetStatus;
  prompt_preview: string;
  thumbnail_url: string | null;
  created_at: string;
}

/**
 * Recent jobs of ANY status (pending/done/failed) for the live 队列任务 panel —
 * newest first. Unlike listForUser (done-only gallery), this includes in-flight
 * `pending` rows so the panel can show real-time progress. User-scoped; thumbnails
 * proxied so the panel never exposes a provider CDN.
 */
export async function listJobsForUser(userId: string | null, limit = 15): Promise<JobView[]> {
  const pool = getPool();
  if (!pool || !userId) return [];
  try {
    const { rows } = await pool.query(
      `SELECT id, kind, status, prompt_preview, thumbnail_url, urls, created_at
         FROM generated_assets
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT $2`,
      [userId, Math.max(1, Math.min(50, Math.floor(limit)))],
    );
    return rows.map((r) => {
      const a = normalize(r as Record<string, unknown>)!;
      return {
        id: a.id,
        kind: a.kind,
        status: a.status,
        prompt_preview: a.prompt_preview ?? "",
        thumbnail_url: proxify(a.thumbnail_url ?? a.urls[0] ?? "") || null,
        created_at: a.created_at,
      };
    });
  } catch (err) {
    console.error("[generated_assets] listJobsForUser failed:", String(err));
    return [];
  }
}

/** Map a stored asset to the legacy gallery `Generation` shape (UI-compatible).
 *  Urls are proxied here so the gallery never exposes a provider CDN domain — the
 *  raw provider/bucket urls stay in the DB (server-side), only the client view is
 *  rewritten to same-origin /api/m/… links. */
function toGenerations(a: GeneratedAsset): Generation[] {
  if (a.kind === "video" && a.urls.length > 1) {
    return a.urls.map((url, index) => toGeneration(a, index, url));
  }
  return [toGeneration(a)];
}

function toGeneration(a: GeneratedAsset, urlIndex = 0, forcedVideoUrl?: string): Generation {
  const isVideo = a.kind === "video";
  const videoUrl = forcedVideoUrl ?? a.urls[urlIndex] ?? a.urls[0] ?? null;
  return {
    id: isVideo && a.urls.length > 1 ? `${a.id}:${urlIndex}` : a.id,
    thumbnail_url: proxify(urlIndex === 0 ? a.thumbnail_url ?? videoUrl ?? "" : videoUrl ?? ""),
    media_type: isVideo ? "video" : "image",
    prompt_preview: isVideo && a.urls.length > 1
      ? `${a.prompt_preview ?? "AI 视频剪辑"} · ${urlIndex + 1}/${a.urls.length}`
      : a.prompt_preview ?? "",
    images: isVideo ? [] : proxifyAll(a.urls),
    video_url: isVideo ? proxify(videoUrl) || null : null,
    context: a.context ?? "",
    created_at: a.created_at,
  };
}
