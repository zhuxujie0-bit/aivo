import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

/**
 * Per-user API key store — show-once pattern.
 *
 * Only the SHA-256 hash of a key is ever persisted; the raw key is returned
 * exactly once by rotateApiKey(). The app currently has single shared-password
 * auth, so all keys live under userId "default" — the record shape is
 * multi-user-ready for when real accounts land.
 *
 * Primary store: Supabase `api_keys` table via the SERVICE-ROLE key. The table
 * has RLS on with no anon policy, so key hashes are reachable only server-side.
 * This is required because Vercel's runtime filesystem is read-only — the old
 * JSON-file write threw a 500 ("生成密钥失败") in production (same class of bug
 * fixed for feedback.ts). Schema: migration 0006_api_keys.
 *
 * Fallback: a gitignored JSON file (atomic write) for local dev / before the
 * table exists. On Vercel the fallback write may itself fail (read-only FS);
 * that error is logged and surfaces a clean failure rather than a 500 loop.
 */

const STORE_PATH = path.join(process.cwd(), "src/lib/api-keys.json");

// Service-role client: api_keys has RLS with no anon policy, so reads/writes
// must use the service-role key. Returns null if unconfigured (→ file fallback).
function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || url === "your_supabase_url_here") return null;
  return createClient(url, key);
}

export const KEY_PREFIX = "ek_live_";
const RANDOM_BYTES = 24; // base64url → 32 URL-safe chars

export type ApiKeyRecord = {
  userId: string;
  hash: string; // sha256 hex of the full key
  prefix: string;
  last4: string;
  createdAt: string; // ISO
};

export type ApiKeyMetadata = {
  exists: boolean;
  prefix: string | null;
  last4: string | null;
  createdAt: string | null;
};

type Store = ApiKeyRecord[];

async function readStore(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// Atomic write: write to a temp file, then rename over the store.
// Rename is atomic on the same filesystem, so readers never see a
// half-written store and rotation can never leave zero/two live keys.
async function writeStore(store: Store): Promise<void> {
  const tmp = `${STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(store, null, 2), "utf-8");
  await fs.rename(tmp, STORE_PATH);
}

function sha256Hex(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

/** Metadata for the current key — never exposes the key itself. */
export async function getApiKeyMetadata(userId = "default"): Promise<ApiKeyMetadata> {
  // Primary: Supabase.
  const supabase = getSupabase();
  if (supabase) {
    const { data, error } = await supabase
      .from("api_keys")
      .select("prefix, last4, created_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (!error) {
      if (!data) return { exists: false, prefix: null, last4: null, createdAt: null };
      return { exists: true, prefix: data.prefix, last4: data.last4, createdAt: data.created_at };
    }
    console.error("[api-key] Supabase read failed, falling back to file:", error.message);
  }

  // Fallback: JSON file (dev / before the table exists).
  const store = await readStore();
  const record = store.find((r) => r.userId === userId);
  if (!record) return { exists: false, prefix: null, last4: null, createdAt: null };
  return {
    exists: true,
    prefix: record.prefix,
    last4: record.last4,
    createdAt: record.createdAt,
  };
}

/**
 * Generate a new key for the user, atomically replacing any existing record.
 * Returns the FULL key — the only time it is ever visible. Only its hash is stored.
 */
export async function rotateApiKey(
  userId = "default"
): Promise<{ key: string; prefix: string; last4: string; createdAt: string }> {
  const randomPart = crypto.randomBytes(RANDOM_BYTES).toString("base64url");
  const key = `${KEY_PREFIX}${randomPart}`;
  const record: ApiKeyRecord = {
    userId,
    hash: sha256Hex(key),
    prefix: KEY_PREFIX,
    last4: key.slice(-4),
    createdAt: new Date().toISOString(),
  };

  // Primary: Supabase upsert (user_id is PK → atomically replaces the old key).
  const supabase = getSupabase();
  if (supabase) {
    const { error } = await supabase.from("api_keys").upsert({
      user_id: record.userId,
      hash: record.hash,
      prefix: record.prefix,
      last4: record.last4,
      created_at: record.createdAt,
    });
    if (!error) {
      return { key, prefix: record.prefix, last4: record.last4, createdAt: record.createdAt };
    }
    console.error("[api-key] Supabase upsert failed, falling back to file:", error.message);
  }

  // Fallback: JSON file (dev / before the table exists; may fail on read-only FS).
  const store = await readStore();
  const next = [...store.filter((r) => r.userId !== userId), record];
  await writeStore(next);

  return { key, prefix: record.prefix, last4: record.last4, createdAt: record.createdAt };
}

/**
 * List all API-key records as metadata (admin console). Never exposes hashes.
 * Sorted newest-first.
 */
export async function listApiKeysMetadata(): Promise<(ApiKeyMetadata & { userId: string })[]> {
  const store = await readStore();
  return store
    .map((r) => ({
      userId: r.userId,
      exists: true,
      prefix: r.prefix,
      last4: r.last4,
      createdAt: r.createdAt,
    }))
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

/**
 * Revoke (delete) a user's API key (admin console). Returns true if a record
 * was removed. Atomic write (temp + rename), same as rotate.
 */
export async function revokeApiKey(userId: string): Promise<boolean> {
  const store = await readStore();
  const next = store.filter((r) => r.userId !== userId);
  if (next.length === store.length) return false;
  await writeStore(next);
  return true;
}

/**
 * Verify a presented API key (e.g. from `Authorization: Bearer ek_live_...`).
 * Hashes and compares in constant time. Returns the owning userId, or null.
 * Exported for future programmatic-API auth.
 */
export async function verifyApiKey(key: string): Promise<string | null> {
  if (!key || !key.startsWith(KEY_PREFIX)) return null;
  const presented = Buffer.from(sha256Hex(key), "hex");

  // Primary: Supabase.
  const supabase = getSupabase();
  if (supabase) {
    const { data, error } = await supabase.from("api_keys").select("user_id, hash");
    if (!error && data) {
      for (const record of data) {
        const stored = Buffer.from(record.hash, "hex");
        if (stored.length === presented.length && crypto.timingSafeEqual(stored, presented)) {
          return record.user_id;
        }
      }
      return null;
    }
    if (error) console.error("[api-key] Supabase verify failed, falling back to file:", error.message);
  }

  // Fallback: JSON file.
  const store = await readStore();
  for (const record of store) {
    const stored = Buffer.from(record.hash, "hex");
    if (stored.length === presented.length && crypto.timingSafeEqual(stored, presented)) {
      return record.userId;
    }
  }
  return null;
}
