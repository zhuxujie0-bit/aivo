// ── LLM provider configuration data layer (llm_providers) ────────────────────
//
// Backs the admin console's "LLM 提供商" panel. An ORDERED list of OpenAI-
// compatible providers (OpenAI / 火山 Ark / DeepSeek …); chatCompletionWithFallback
// (src/lib/llm.ts) walks the enabled ones by `order` and fails over.
//
// STORE: PostgreSQL `llm_providers` (migration 0013) is the source of truth in
// prod. A gitignored JSON file is the LOCAL-DEV / pre-table fallback — same dual-
// store pattern as src/lib/api-keys.ts, with the same caching shape as
// src/lib/model-configs.ts (60s TTL + explicit invalidate after writes).
//
// SECURITY: the raw API key is NEVER stored here and NEVER returned to the admin
// UI. We persist only `apiKeyEnv` (the NAME of the env var, e.g. "OPENAI_API_KEY")
// and resolve `process.env[apiKeyEnv]` at call time. The public/admin shape
// (ProviderConfig) exposes `hasKey: boolean` instead of the secret. Only the
// internal ResolvedProvider (used by llm.ts in-process) carries the real key.

import { promises as fs } from "fs";
import path from "path";
import { getPool } from "@/lib/pg";

// ── Types ────────────────────────────────────────────────────────────────────

/** Stored row shape (no secret — only the env-var NAME that holds the key). */
export interface ProviderRecord {
  id: string;
  label: string;
  baseURL: string; // OpenAI-compatible base, e.g. "https://api.openai.com/v1"
  model: string; // model id sent to that provider, e.g. "gpt-4o-mini"
  apiKeyEnv: string; // NAME of the env var holding the key, e.g. "OPENAI_API_KEY"
  enabled: boolean;
  order: number; // ascending priority; lower = tried first
  // Tri-state vision capability hint (default undefined = "unknown"):
  //   • false → this model is TEXT-ONLY; llm.ts pre-strips image_url parts before
  //     the first send, skipping a guaranteed 400 round-trip (e.g. gpt-5.4 text).
  //   • true / undefined → send multimodal as-is; llm.ts still catches a
  //     vision-unsupported 400 and retries text-only, so a mislabeled provider
  //     degrades gracefully instead of failing the request.
  supportsVision?: boolean;
}

/** What the admin API returns — never includes the raw key. */
export type ProviderConfig = ProviderRecord & { hasKey: boolean };

/** Internal-only: a record with its key resolved from env (used by llm.ts). */
export type ResolvedProvider = ProviderRecord & { apiKey: string };

// ── Local-dev JSON fallback (gitignored, see .gitignore) ──────────────────────

const STORE_PATH = path.join(process.cwd(), "src/lib/llm-providers.json");

// Seed mirrors migration 0013's INSERT: OpenAI (via OPENAI_API_KEY) as order 1.
// Used only when neither the DB nor a JSON file is available, so local dev and a
// fresh prod box both have a working default rather than "no providers".
const SEED_PROVIDERS: ProviderRecord[] = [
  {
    id: "openai-local",
    label: "OpenAI Local",
    baseURL: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    apiKeyEnv: "OPENAI_API_KEY",
    enabled: true,
    order: 1,
    supportsVision: true,
  },
];

async function readFileStore(): Promise<ProviderRecord[] | null> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ProviderRecord[]) : null;
  } catch {
    return null; // missing/corrupt → caller uses the seed
  }
}

async function writeFileStore(rows: ProviderRecord[]): Promise<void> {
  // Atomic write (temp + rename), same as api-keys.ts. On Vercel's read-only FS
  // this throws — logged by the caller; prod uses the DB path anyway.
  const tmp = `${STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(rows, null, 2), "utf-8");
  await fs.rename(tmp, STORE_PATH);
}

// ── Process cache (mirror model-configs.ts) ──────────────────────────────────

let cache: { at: number; rows: ProviderRecord[] } | null = null;
const CACHE_TTL_MS = 60 * 1000;

/** Invalidate the cache after a write so changes take effect immediately. */
export function invalidateProviderCache(): void {
  cache = null;
}

// Normalize a raw row from DB/JSON into a well-typed ProviderRecord (defensive:
// coerce types, trim strings, default booleans/order) so a malformed store entry
// can't crash the fallback loop.
function normalize(row: Record<string, unknown>, idx: number): ProviderRecord {
  const id =
    typeof row.id === "string" && row.id.trim()
      ? row.id.trim()
      : `provider-${idx}`;
  return {
    id,
    label: typeof row.label === "string" ? row.label : id,
    baseURL: typeof row.baseURL === "string" ? row.baseURL.trim() : "",
    model: typeof row.model === "string" ? row.model.trim() : "",
    apiKeyEnv:
      typeof row.apiKeyEnv === "string" && row.apiKeyEnv.trim()
        ? row.apiKeyEnv.trim()
        : "OPENAI_API_KEY",
    enabled: row.enabled !== false,
    order: typeof row.order === "number" ? row.order : idx,
    // Only coerce to a boolean when the store explicitly set one; otherwise leave
    // undefined so "unknown" stays distinct from an explicit false.
    supportsVision:
      typeof row.supportsVision === "boolean" ? row.supportsVision : undefined,
  };
}

// DB column names are snake_case; map to our camelCase record.
// NOTE: `supports_vision` is mapped defensively but is NOT in the SELECT below
// (migration 0013 has no such column in prod) — so it resolves to undefined
// there. It's settable via the local JSON store / a future migration; until then
// llm.ts's catch-and-retry covers vision-unsupported providers regardless.
function fromDbRow(r: Record<string, unknown>, idx: number): ProviderRecord {
  return normalize(
    {
      id: r.id,
      label: r.label,
      baseURL: r.base_url,
      model: r.model,
      apiKeyEnv: r.api_key_env,
      enabled: r.enabled,
      order: r.sort_order,
      supportsVision: r.supports_vision,
    },
    idx,
  );
}

async function loadAll(force = false): Promise<ProviderRecord[]> {
  if (!force && cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.rows;

  const pool = getPool();
  if (pool) {
    try {
      const { rows } = await pool.query(
        `SELECT id, label, base_url, model, api_key_env, enabled, sort_order
           FROM llm_providers ORDER BY sort_order ASC`,
      );
      const list = (rows as Record<string, unknown>[]).map(fromDbRow);
      cache = { at: Date.now(), rows: list };
      return list;
    } catch (err) {
      // Table not migrated yet / DB hiccup → fall through to file/seed instead
      // of throwing, so the app keeps generating (graceful-degrade).
      console.error("[llm-config] DB load failed, falling back to file:", (err as Error).message);
    }
  }

  // File fallback (local dev / before the table exists).
  const file = await readFileStore();
  const rows = (file ?? SEED_PROVIDERS).map((r, i) => normalize(r as unknown as Record<string, unknown>, i));
  cache = { at: Date.now(), rows };
  return rows;
}

// ── Key resolution ────────────────────────────────────────────────────────────
// `apiKeyEnv` historically held the NAME of an env var. Operators naturally paste
// the actual key instead, so we accept BOTH: if the value names a real env var (or
// looks like an UPPER_SNAKE env-var name), resolve from env; otherwise treat it as
// a literal key pasted in the admin UI. The literal key is masked in the admin GET
// and never printed, so it isn't echoed back over HTTP or in error messages.
function looksLikeEnvName(s: string): boolean {
  return /^[A-Z][A-Z0-9_]*$/.test(s);
}
/** True when apiKeyEnv holds a pasted literal key (not an env-var name). */
function isLiteralKey(s: string): boolean {
  return !!s && !(s in process.env) && !looksLikeEnvName(s);
}
/** Resolve the usable key: env value for an env name, else the literal itself. */
function resolveKey(s: string): string {
  if (!s) return "";
  if (s in process.env) return process.env[s] ?? "";
  if (looksLikeEnvName(s)) return ""; // an (unset) env-var name → no key
  return s; // literal pasted key
}
/** Mask a literal key for display so the admin GET never echoes the raw secret. */
function maskKey(s: string): string {
  return s.length <= 10 ? "••••" : `${s.slice(0, 5)}…${s.slice(-4)}`;
}
/** Did the UI send back a masked placeholder (= "keep the stored key")? */
export function isMaskedKey(s: string | undefined): boolean {
  return !!s && (s.includes("…") || s.includes("•"));
}

// ── Public read API ──────────────────────────────────────────────────────────

/**
 * All providers as admin-safe config (with `hasKey`, no raw secret), sorted by
 * `order`. A literal pasted key is MASKED in `apiKeyEnv` so the GET never echoes
 * it; an env-var NAME is returned as-is (it isn't secret).
 */
export async function listProviders(): Promise<ProviderConfig[]> {
  const rows = await loadAll(true); // admin/runtime read → always fresh-ish; cache still set
  return rows
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((r) => ({
      ...r,
      apiKeyEnv: isLiteralKey(r.apiKeyEnv) ? maskKey(r.apiKeyEnv) : r.apiKeyEnv,
      hasKey: !!resolveKey(r.apiKeyEnv),
    }));
}

/**
 * Internal: providers with their API keys resolved (env value OR literal paste).
 * NEVER expose this over HTTP — it carries the raw secret. Consumed only by llm.ts.
 */
export async function listResolvedProviders(): Promise<ResolvedProvider[]> {
  const rows = await loadAll();
  return rows
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((r) => ({ ...r, apiKey: resolveKey(r.apiKeyEnv) }));
}

// ── Public write API (admin) ─────────────────────────────────────────────────

/**
 * Replace the ENTIRE provider list (the admin panel sends the full ordered set).
 * Writes to PG when available (transactional truncate+insert), else the JSON
 * file. Re-derives `order` from array position if the caller didn't set it, so
 * drag-reorder in the UI just works. Returns the new admin-safe list.
 *
 * Raw keys are never accepted or stored — only `apiKeyEnv`. Any `apiKey`/`hasKey`
 * fields on the incoming objects are ignored.
 */
export async function replaceProviders(
  input: Array<Partial<ProviderRecord>>,
): Promise<ProviderConfig[]> {
  // If the UI sent back a MASKED apiKeyEnv (= "key unchanged"), restore the real
  // stored value for that provider id so a re-save doesn't clobber the key with
  // its own mask. A freshly-typed key (not masked) is stored as-is.
  const existing = await loadAll(true);
  // Sanitize + assign deterministic order from array position.
  const rows: ProviderRecord[] = input.map((raw, idx) => {
    let apiKeyEnv = typeof raw.apiKeyEnv === "string" ? raw.apiKeyEnv : "";
    if (isMaskedKey(apiKeyEnv)) {
      const prev = existing.find((e) => e.id === raw.id);
      if (prev) apiKeyEnv = prev.apiKeyEnv;
    }
    return normalize(
      { ...raw, apiKeyEnv, order: typeof raw.order === "number" ? raw.order : idx },
      idx,
    );
  });

  const pool = getPool();
  if (pool) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM llm_providers");
      for (const r of rows) {
        await client.query(
          `INSERT INTO llm_providers (id, label, base_url, model, api_key_env, enabled, sort_order)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [r.id, r.label, r.baseURL, r.model, r.apiKeyEnv, r.enabled, r.order],
        );
      }
      await client.query("COMMIT");
      invalidateProviderCache();
      return listProviders();
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      console.error("[llm-config] DB replace failed:", (err as Error).message);
      throw err;
    } finally {
      client.release();
    }
  }

  // File fallback (local dev). May throw on a read-only FS — let the route 500
  // with a clear message rather than silently no-op.
  await writeFileStore(rows);
  invalidateProviderCache();
  return listProviders();
}
