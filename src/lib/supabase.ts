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
  phone: string | null;
  nickname: string | null;
  avatar_url: string | null;
  credits: number;
  created_at: string;
  openid?: string | null;
  unionid?: string | null;
  disabled?: boolean;
}

const USER_COLUMNS = "id, phone, nickname, avatar_url, credits, created_at, openid, unionid, disabled";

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

/**
 * Update the user's nickname (个人中心 edit). Returns the updated row, or null
 * on failure. Only nickname is editable — phone/credits are not user-writable.
 */
export async function updateUserNickname(id: string, nickname: string): Promise<UserRecord | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("users")
    .update({ nickname })
    .eq("id", id)
    .select(USER_COLUMNS)
    .single();
  if (error) {
    console.error("[users] updateUserNickname failed:", error.message);
    return null;
  }
  return (data as unknown as UserRecord) ?? null;
}

/**
 * Update the user's avatar (个人中心 头像). `avatarUrl` is a preset path
 * (`/avatars/preset-NN.png`) or a fal CDN URL from `/api/upload` — the caller
 * (PUT /api/user/me) is responsible for validating it before persisting.
 * Returns the updated row, or null on failure.
 */
export async function updateUserAvatar(id: string, avatarUrl: string): Promise<UserRecord | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("users")
    .update({ avatar_url: avatarUrl })
    .eq("id", id)
    .select(USER_COLUMNS)
    .single();
  if (error) {
    console.error("[users] updateUserAvatar failed:", error.message);
    return null;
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

// ── WeChat OA login (users.openid + wechat_login_scenes) ─────────────────────
//
// Helpers for 微信公众号扫码关注登录. See `.team/contracts/wechat-oa-login.md`.
// All degrade gracefully (return null/false + log) when Supabase is unconfigured.

/** Find a user by their WeChat openid. */
export async function findUserByOpenid(openid: string): Promise<UserRecord | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("users")
    .select(USER_COLUMNS)
    .eq("openid", openid)
    .maybeSingle();
  if (error) {
    console.error("[users] findUserByOpenid failed:", error.message);
    return null;
  }
  return (data as unknown as UserRecord) ?? null;
}

/** Create a phone-less WeChat user (openid required, unionid optional). */
export async function createWeChatUser(
  openid: string,
  unionid?: string | null,
): Promise<UserRecord | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("users")
    .insert({ openid, unionid: unionid ?? null })
    .select(USER_COLUMNS)
    .single();
  if (error) {
    // Likely a unique-violation race on openid — re-fetch the now-existing row.
    console.error("[users] createWeChatUser failed, re-fetching:", error.message);
    return findUserByOpenid(openid);
  }
  return (data as unknown as UserRecord) ?? null;
}

/** Attach (or update) a verified phone on a user. Returns the updated row. */
export async function attachPhoneToUser(
  id: string,
  phone: string,
): Promise<UserRecord | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("users")
    .update({ phone })
    .eq("id", id)
    .select(USER_COLUMNS)
    .single();
  if (error) {
    console.error("[users] attachPhoneToUser failed:", error.message);
    return null;
  }
  return (data as unknown as UserRecord) ?? null;
}

/**
 * Attach an openid (and optional unionid) to an existing (legacy phone-only)
 * account, then delete the now-redundant phone-less WeChat stub. Used by the
 * bind-phone merge path. Returns the merged (kept) row.
 */
export async function attachOpenidToUser(
  id: string,
  openid: string,
  unionid: string | null,
  deleteStubId: string,
): Promise<UserRecord | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  // Free the unique openid from the phone-less stub BEFORE attaching it to the
  // kept account — otherwise the UPDATE below violates uq_users_openid because
  // the stub still holds the same openid (this was the bind-phone 500 bug).
  // Null it (no FK issues) rather than delete-first, then best-effort delete after.
  if (deleteStubId && deleteStubId !== id) {
    const { error: clrErr } = await supabase
      .from("users")
      .update({ openid: null, unionid: null })
      .eq("id", deleteStubId);
    if (clrErr) {
      console.error("[users] stub openid clear failed:", clrErr.message);
      return null;
    }
  }
  const { data, error } = await supabase
    .from("users")
    .update({ openid, unionid })
    .eq("id", id)
    .select(USER_COLUMNS)
    .single();
  if (error) {
    console.error("[users] attachOpenidToUser failed:", error.message);
    return null;
  }
  // Best-effort cleanup of the now-emptied stub (ignore FK failures — a phone-less,
  // openid-less, credit-less row is harmless).
  if (deleteStubId && deleteStubId !== id) {
    const { error: delErr } = await supabase.from("users").delete().eq("id", deleteStubId);
    if (delErr) console.error("[users] stub delete (best-effort) failed:", delErr.message);
  }
  return (data as unknown as UserRecord) ?? null;
}

/** Delete a user row (used by the bind-phone merge to remove a redundant stub). */
export async function deleteUser(id: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  const { error } = await supabase.from("users").delete().eq("id", id);
  if (error) console.error("[users] deleteUser failed:", error.message);
}

export interface LoginSceneRow {
  scene: string;
  status: string;
  openid: string | null;
  user_id: string | null;
  is_new_user: boolean | null;
  ticket: string | null;
  created_at: string;
  expires_at: string;
}

const SCENE_COLUMNS = "scene, status, openid, user_id, is_new_user, ticket, created_at, expires_at";

/** Insert a pending login scene with the given absolute expiry (ISO). */
export async function createLoginScene(
  scene: string,
  expiresAtISO: string,
  ticket?: string | null,
): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase) return false;
  const { error } = await supabase
    .from("wechat_login_scenes")
    .insert({ scene, status: "pending", expires_at: expiresAtISO, ticket: ticket ?? null });
  if (error) {
    console.error("[wechat_login_scenes] createLoginScene failed:", error.message);
    return false;
  }
  return true;
}

/** Read a login scene row by its scene string. */
export async function getLoginScene(scene: string): Promise<LoginSceneRow | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("wechat_login_scenes")
    .select(SCENE_COLUMNS)
    .eq("scene", scene)
    .maybeSingle();
  if (error) {
    console.error("[wechat_login_scenes] getLoginScene failed:", error.message);
    return null;
  }
  return (data as unknown as LoginSceneRow) ?? null;
}

/** Mark a scene authorized and bind the scanned openid + user. */
export async function authorizeScene(
  scene: string,
  openid: string,
  userId: string,
  isNewUser: boolean,
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  const { error } = await supabase
    .from("wechat_login_scenes")
    .update({ status: "authorized", openid, user_id: userId, is_new_user: isNewUser })
    .eq("scene", scene);
  if (error) console.error("[wechat_login_scenes] authorizeScene failed:", error.message);
}

/** Mark a scene consumed (single-use) after a successful authorized poll. */
export async function consumeScene(scene: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  const { error } = await supabase
    .from("wechat_login_scenes")
    .update({ status: "consumed" })
    .eq("scene", scene);
  if (error) console.error("[wechat_login_scenes] consumeScene failed:", error.message);
}
