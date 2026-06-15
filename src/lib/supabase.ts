import { createClient } from "@supabase/supabase-js";

const CONV_ID = "admin";

export function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url === "your_supabase_url_here") return null;
  return createClient(url, key);
}

// ── Conversation (legacy) ────────────────────────────────────────────────────

export async function loadConversation() {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data } = await supabase
    .from("conversations")
    .select("messages, selected_image, selected_video")
    .eq("id", CONV_ID)
    .single();
  return data ?? null;
}

export async function saveConversation(payload: {
  messages: unknown[];
  selected_image: string | null;
  selected_video: string | null;
}) {
  const supabase = getSupabase();
  if (!supabase) return;
  await supabase.from("conversations").upsert({
    id: CONV_ID,
    messages: payload.messages,
    selected_image: payload.selected_image,
    selected_video: payload.selected_video,
    updated_at: new Date().toISOString(),
  });
}

// ── Phone-OTP accounts (users + sms_codes) ───────────────────────────────────
//
// Real per-user accounts backed by Supabase. OTP codes are stored HASHED
// (never plaintext) with a per-attempt counter and a 5-minute expiry.
//
// Schema + RLS to run once in the Supabase SQL editor: see
// .team/contracts/sms-accounts.md. All helpers degrade gracefully — if
// Supabase is unconfigured or the table is missing, they return null/false
// (with a server-side log) instead of throwing, so a request surfaces a clean
// error rather than a 500 loop.
//
// Security: getSupabase() prefers SUPABASE_SERVICE_ROLE_KEY. Set it in
// production so these tables (phone numbers, code hashes) are not readable
// through the public anon key. See the contract's security notes.

export interface UserRecord {
  id: string;
  phone: string;
  nickname: string | null;
  credits: number;
  created_at: string;
}

const USER_COLUMNS = "id, phone, nickname, credits, created_at";

export async function findUserByPhone(phone: string): Promise<UserRecord | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("users")
    .select(USER_COLUMNS)
    .eq("phone", phone)
    .maybeSingle();
  if (error) {
    console.error("[users] findUserByPhone failed:", error.message);
    return null;
  }
  return (data as unknown as UserRecord) ?? null;
}

export async function findUserById(id: string): Promise<UserRecord | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("users")
    .select(USER_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("[users] findUserById failed:", error.message);
    return null;
  }
  return (data as unknown as UserRecord) ?? null;
}

/**
 * Find an existing user by phone, or create one. Handles the unique-violation
 * race (two concurrent verifies for a brand-new phone) by re-fetching on
 * insert error rather than surfacing the conflict.
 */
export async function findOrCreateUser(phone: string): Promise<UserRecord | null> {
  const existing = await findUserByPhone(phone);
  if (existing) return existing;

  const supabase = getSupabase();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("users")
    .insert({ phone })
    .select(USER_COLUMNS)
    .single();

  if (error) {
    // Likely a unique-violation race — the row now exists, so re-fetch.
    console.error("[users] insert failed, re-fetching:", error.message);
    return findUserByPhone(phone);
  }
  return (data as unknown as UserRecord) ?? null;
}

export interface SmsCodeRow {
  id: string;
  code_hash: string;
  expires_at: string;
  attempts: number;
}

/** Insert a hashed OTP with a 5-minute expiry. Returns false on failure. */
export async function insertSmsCode(phone: string, codeHash: string): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase) return false;
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString(); // 5 min
  const { error } = await supabase
    .from("sms_codes")
    .insert({ phone, code_hash: codeHash, expires_at: expiresAt });
  if (error) {
    console.error("[sms_codes] insert failed:", error.message);
    return false;
  }
  return true;
}

/**
 * Rate-limit ledger: how many codes were sent to this phone in the last
 * `windowMs`, and the timestamp of the most recent one. Reuses the sms_codes
 * rows so no extra table is needed.
 */
export async function getRecentSmsActivity(
  phone: string,
  windowMs: number,
): Promise<{ count: number; lastSentAt: string | null }> {
  const supabase = getSupabase();
  if (!supabase) return { count: 0, lastSentAt: null };
  const since = new Date(Date.now() - windowMs).toISOString();
  const { data, error } = await supabase
    .from("sms_codes")
    .select("created_at")
    .eq("phone", phone)
    .gte("created_at", since)
    .order("created_at", { ascending: false });
  if (error) {
    console.error("[sms_codes] getRecentSmsActivity failed:", error.message);
    return { count: 0, lastSentAt: null };
  }
  const rows = data ?? [];
  return {
    count: rows.length,
    lastSentAt: rows.length > 0 ? (rows[0] as { created_at: string }).created_at : null,
  };
}

/** Latest unexpired code row for a phone (for verification). */
export async function getLatestUnexpiredSmsCode(phone: string): Promise<SmsCodeRow | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("sms_codes")
    .select("id, code_hash, expires_at, attempts")
    .eq("phone", phone)
    .gt("expires_at", now)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    console.error("[sms_codes] getLatestUnexpiredSmsCode failed:", error.message);
    return null;
  }
  return (data as unknown as SmsCodeRow) ?? null;
}

/** Increment the attempt counter on a wrong-code submission. */
export async function incrementSmsAttempts(id: string, current: number): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  const { error } = await supabase
    .from("sms_codes")
    .update({ attempts: current + 1 })
    .eq("id", id);
  if (error) console.error("[sms_codes] incrementSmsAttempts failed:", error.message);
}

/** Invalidate a code after successful use (delete the row). */
export async function deleteSmsCode(id: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  const { error } = await supabase.from("sms_codes").delete().eq("id", id);
  if (error) console.error("[sms_codes] deleteSmsCode failed:", error.message);
}
