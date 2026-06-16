import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";

/**
 * Per-user API key store — show-once pattern.
 *
 * Only the SHA-256 hash of a key is ever persisted; the raw key is returned
 * exactly once by rotateApiKey(). Storage is a gitignored JSON file
 * (same pattern as knowledge-base-user.json). The app currently has
 * single shared-password auth, so all keys live under userId "default" —
 * the record shape is multi-user-ready for when real accounts land.
 * To migrate to Supabase later, swap readStore/writeStore only.
 */

const STORE_PATH = path.join(process.cwd(), "src/lib/api-keys.json");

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
  const store = await readStore();
  for (const record of store) {
    const stored = Buffer.from(record.hash, "hex");
    if (stored.length === presented.length && crypto.timingSafeEqual(stored, presented)) {
      return record.userId;
    }
  }
  return null;
}
