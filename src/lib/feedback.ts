import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { createClient } from "@supabase/supabase-js";

/**
 * Durable feedback store.
 *
 * Primary: insert into the Supabase `feedback` table (durable on Vercel, where
 * the filesystem is read-only at runtime — see MEMORY.md / Hobby plan notes).
 * Winston can retrieve rows straight from the Supabase dashboard.
 *
 * Fallback: if Supabase is unconfigured or the insert fails, append to a
 * gitignored JSON file via the same atomic-write pattern as api-keys.ts /
 * orders.ts. This guarantees nothing is lost in local dev or before the
 * Supabase table/RLS policy is provisioned. On Vercel the fallback write may
 * itself fail (read-only FS) — that error is logged and swallowed so the
 * request still surfaces a clean failure to the client rather than a 500 loop.
 *
 * Supabase setup required (run once in the SQL editor) — see
 * .team/contracts/feedback.md:
 *
 *   create table if not exists feedback (
 *     id uuid primary key default gen_random_uuid(),
 *     message text not null,
 *     page text,
 *     created_at timestamptz not null default now()
 *   );
 *   alter table feedback enable row level security;
 *   create policy "anon can insert feedback"
 *     on feedback for insert to anon with check (true);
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

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url === "your_supabase_url_here") return null;
  return createClient(url, key);
}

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

  // Primary: Supabase (durable in production).
  const supabase = getSupabase();
  if (supabase) {
    const { error } = await supabase.from("feedback").insert({
      id: record.id,
      message: record.message,
      page: record.page,
      created_at: record.created_at,
    });
    if (!error) return true;
    console.error("[feedback] Supabase insert failed, falling back to file store:", error.message);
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
