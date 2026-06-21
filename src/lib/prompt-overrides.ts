// ── Prompt-template overrides data layer (prompt_overrides) ──────────────────
//
// Backs the admin console's "提示词模板" panel. The app's prompt building blocks
// (platform visual rules, China-vs-Western market rules, 详情图 section formats)
// currently live as CODE CONSTANTS in src/lib/knowledge-base.ts and
// src/lib/prompt-framework.ts. This layer lets an operator OVERRIDE any of them
// at runtime without a redeploy — defaults come from code, overrides come from a
// store and win when present.
//
// STORE: PostgreSQL `prompt_overrides` (migration 0013) in prod; a gitignored
// JSON file locally (same dual-store + cache pattern as llm-config.ts).
//
// KEY: each override is addressed by { type, platform, lang } where
//   • type     — which block: "platform-rule" | "market-rule" | "detail-format"
//   • platform — the platform name for platform-rule (e.g. "小红书"); for
//                market-rule it's the market ("China" | "Western"); for
//                detail-format it's the market too. "" / "*" = not platform-scoped.
//   • lang     — reserved for future per-language variants; "" = default/all.
// resolveTemplate(key) returns the override value if one exists, else the code
// default — so callers always get *something*.
//
// NOTE (reconciliation): when fix/fallback-templates-zh lands its exported zh/en
// structure, point getDefaultTemplates() at it — a one-function change here.

import { promises as fs } from "fs";
import path from "path";
import { getPool } from "@/lib/pg";
import { PLATFORM_RULES, DETAIL_PAGE_FORMAT_CHINESE, DETAIL_PAGE_FORMAT_WESTERN } from "@/lib/knowledge-base";
import { MARKET_RULES } from "@/lib/prompt-framework";

// ── Types ────────────────────────────────────────────────────────────────────

export type TemplateType = "platform-rule" | "market-rule" | "detail-format";

export interface TemplateKey {
  type: TemplateType;
  platform: string; // platform name, market name, or "" / "*"
  lang: string; // "" = default; reserved for future per-language variants
}

export interface TemplateOverride extends TemplateKey {
  value: string; // the override text
}

/** A default template entry: its addressing key plus the code-constant value. */
export interface DefaultTemplate extends TemplateKey {
  value: string;
  label: string; // human label for the admin UI ("平台规则 · 小红书")
}

// ── Default templates (read from code constants) ─────────────────────────────

/**
 * The full set of overridable templates with their CURRENT code-constant values.
 * The admin UI renders these as the "default" column; an operator edits one to
 * create an override. Single source of truth = the same constants the runtime
 * prompt builders use, so defaults never drift from behavior.
 */
export function getDefaultTemplates(): DefaultTemplate[] {
  const out: DefaultTemplate[] = [];

  // Platform visual rules (one per platform).
  for (const [platform, value] of Object.entries(PLATFORM_RULES)) {
    out.push({ type: "platform-rule", platform, lang: "", value, label: `平台规则 · ${platform}` });
  }

  // Market (China vs Western) aesthetic rules.
  for (const market of ["China", "Western"] as const) {
    out.push({
      type: "market-rule",
      platform: market,
      lang: "",
      value: MARKET_RULES[market],
      label: `市场规则 · ${market === "China" ? "国内" : "海外"}`,
    });
  }

  // 详情图 section formats (China 8-section / Western 6-section).
  out.push({
    type: "detail-format",
    platform: "China",
    lang: "",
    value: DETAIL_PAGE_FORMAT_CHINESE,
    label: "详情图结构 · 国内 (8 段)",
  });
  out.push({
    type: "detail-format",
    platform: "Western",
    lang: "",
    value: DETAIL_PAGE_FORMAT_WESTERN,
    label: "详情图结构 · 海外 (6 段)",
  });

  return out;
}

// ── Stable key string (for map lookups / dedup) ──────────────────────────────

function keyStr(k: TemplateKey): string {
  // Normalize empty/"*" platform+lang so "" and "*" address the same slot.
  const platform = k.platform && k.platform !== "*" ? k.platform : "";
  const lang = k.lang && k.lang !== "*" ? k.lang : "";
  return `${k.type}::${platform}::${lang}`;
}

// ── Local-dev JSON fallback (gitignored) ─────────────────────────────────────

const STORE_PATH = path.join(process.cwd(), "src/lib/prompt-overrides.json");

async function readFileStore(): Promise<TemplateOverride[]> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TemplateOverride[]) : [];
  } catch {
    return [];
  }
}

async function writeFileStore(rows: TemplateOverride[]): Promise<void> {
  const tmp = `${STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(rows, null, 2), "utf-8");
  await fs.rename(tmp, STORE_PATH);
}

// ── Process cache (mirror model-configs.ts) ──────────────────────────────────

let cache: { at: number; rows: TemplateOverride[] } | null = null;
const CACHE_TTL_MS = 60 * 1000;

export function invalidateOverrideCache(): void {
  cache = null;
}

function normalizeOverride(row: Record<string, unknown>): TemplateOverride | null {
  const type = row.type;
  if (type !== "platform-rule" && type !== "market-rule" && type !== "detail-format") return null;
  const value = typeof row.value === "string" ? row.value : "";
  if (!value.trim()) return null; // an empty override is a no-op → drop it
  return {
    type,
    platform: typeof row.platform === "string" ? row.platform : "",
    lang: typeof row.lang === "string" ? row.lang : "",
    value,
  };
}

async function loadOverrides(force = false): Promise<TemplateOverride[]> {
  if (!force && cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.rows;

  const pool = getPool();
  if (pool) {
    try {
      const { rows } = await pool.query(
        `SELECT type, platform, lang, value FROM prompt_overrides`,
      );
      const list = (rows as Record<string, unknown>[])
        .map(normalizeOverride)
        .filter((r): r is TemplateOverride => r !== null);
      cache = { at: Date.now(), rows: list };
      return list;
    } catch (err) {
      console.error("[prompt-overrides] DB load failed, falling back to file:", (err as Error).message);
    }
  }

  const file = (await readFileStore())
    .map((r) => normalizeOverride(r as unknown as Record<string, unknown>))
    .filter((r): r is TemplateOverride => r !== null);
  cache = { at: Date.now(), rows: file };
  return file;
}

// ── Public read API ──────────────────────────────────────────────────────────

/** All current overrides (admin panel "overrides" column). */
export async function getOverrides(): Promise<TemplateOverride[]> {
  return loadOverrides(true);
}

/**
 * Resolve a single template by key: the override value if one exists, else the
 * code default. Returns `undefined` only when neither exists (unknown key).
 * Prompt builders can adopt this incrementally to honor admin overrides.
 */
export async function resolveTemplate(key: TemplateKey): Promise<string | undefined> {
  const overrides = await loadOverrides();
  const want = keyStr(key);
  const hit = overrides.find((o) => keyStr(o) === want);
  if (hit) return hit.value;
  const def = getDefaultTemplates().find((d) => keyStr(d) === want);
  return def?.value;
}

// ── Public write API (admin) ─────────────────────────────────────────────────

/**
 * Replace the ENTIRE override set (the admin panel sends the full list; an entry
 * absent from the list = "revert to default"). Empty-valued entries are dropped.
 * Writes to PG when available (transactional), else the JSON file.
 */
export async function setOverrides(input: Array<Partial<TemplateOverride>>): Promise<TemplateOverride[]> {
  // Sanitize + dedup by key (last write wins for a duplicated slot).
  const byKey = new Map<string, TemplateOverride>();
  for (const raw of input) {
    const norm = normalizeOverride(raw as Record<string, unknown>);
    if (norm) byKey.set(keyStr(norm), norm);
  }
  const rows = [...byKey.values()];

  const pool = getPool();
  if (pool) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM prompt_overrides");
      for (const r of rows) {
        await client.query(
          `INSERT INTO prompt_overrides (type, platform, lang, value)
             VALUES ($1, $2, $3, $4)`,
          [r.type, r.platform, r.lang, r.value],
        );
      }
      await client.query("COMMIT");
      invalidateOverrideCache();
      return getOverrides();
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      console.error("[prompt-overrides] DB replace failed:", (err as Error).message);
      throw err;
    } finally {
      client.release();
    }
  }

  await writeFileStore(rows);
  invalidateOverrideCache();
  return getOverrides();
}
