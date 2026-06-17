import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { getPool } from "@/lib/pg";

/**
 * Durable feedback store.
 *
 * Primary: insert into the self-hosted PostgreSQL `feedback` table (durable on
 * the ECS). Winston can retrieve rows straight from psql.
 *
 * Fallback: if the DB is unconfigured or the insert fails, append to a
 * gitignored JSON file via the same atomic-write pattern as api-keys.ts /
 * orders.ts. This guarantees nothing is lost in local dev or before the
 * table exists. On a read-only FS the fallback write may itself fail — that
 * error is logged and swallowed so the request still surfaces a clean failure
 * to the client rather than a 500 loop.
 *
 * Table DDL (in the ECS baseline schema) — see .team/contracts/feedback.md:
 *
 *   create table if not exists feedback (
 *     id uuid primary key default gen_random_uuid(),
 *     message text not null,
 *     page text,
 *     created_at timestamptz not null default now()
 *   );
 */

export const MAX_MESSAGE_LENGTH = 2000;
export const MAX_PAGE_LENGTH = 512;

const STORE_PATH = path.join(process.cwd(), "src/lib/feedback.json");

export type FeedbackRecord = {
  id: string;
  message: string;
  page: string | null;
  created_at: string; // ISO
};

async function readStore(): Promise<FeedbackRecord[]> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// Atomic append: write to a temp file, then rename over the store so readers
// never see a half-written file (matches api-keys.ts).
async function appendToFileStore(record: FeedbackRecord): Promise<void> {
  const store = await readStore();
  store.push(record);
  const tmp = `${STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(store, null, 2), "utf-8");
  await fs.rename(tmp, STORE_PATH);
}

/**
 * Persist one feedback entry durably.
 * Returns true if stored (Supabase or file fallback), false if both failed.
 * Never throws — callers translate the boolean into the HTTP response.
 */
export async function saveFeedback(message: string, page: string | null): Promise<boolean> {
  const record: FeedbackRecord = {
    id: randomUUID(),
    message,
    page,
    created_at: new Date().toISOString(),
  };

  // Primary: PostgreSQL (durable in production).
  const pool = getPool();
  if (pool) {
    try {
      await pool.query(
        `INSERT INTO feedback (id, message, page, created_at) VALUES ($1, $2, $3, $4)`,
        [record.id, record.message, record.page, record.created_at],
      );
      return true;
    } catch (err) {
      console.error("[feedback] PG insert failed, falling back to file store:", (err as Error).message);
    }
  }

  // Fallback: gitignored JSON file (durable in dev / persistent-disk hosts).
  try {
    await appendToFileStore(record);
    return true;
  } catch (err) {
    console.error("[feedback] file-store fallback failed:", String(err));
    return false;
  }
}
