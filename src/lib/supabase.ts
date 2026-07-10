// ── Data-access layer (node-postgres) ────────────────────────────────────────
//
// Rewritten from the Supabase JS client to node-postgres (`pg`) so the app runs
// against the self-hosted PostgreSQL on the Aliyun ECS. Every exported function
// keeps its original signature; only the query bodies changed. All queries are
// parameterised ($1, $2, …) and wrapped in try/catch to reproduce the previous
// graceful-degrade contract (log + return null/false/[] instead of 500-looping).
//
// `getPool()` returns null when DATABASE_URL is unset — same "unconfigured →
// null" semantics the old getSupabase() had.
//
// Note: this module historically exported getSupabase(); that abstraction is
// gone. All former importers now use getPool() from "@/lib/pg" directly.
import { getPool } from "@/lib/pg";

const CONV_ID = "admin";

// ── Conversation (legacy) ────────────────────────────────────────────────────
//
// UNUSED on this branch (no callers anywhere in src/), and the `conversations`
// table is NOT part of the ECS baseline schema. Ported for signature parity +
// graceful degradation only; slated for deletion at decommission (runbook §d).

export async function loadConversation() {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      "SELECT messages, selected_image, selected_video FROM conversations WHERE id = $1",
      [CONV_ID],
    );
    return rows[0] ?? null;
  } catch (err) {
    console.error("[conversations] loadConversation failed:", (err as Error).message);
    return null;
  }
}

export async function saveConversation(payload: {
  messages: unknown[];
  selected_image: string | null;
  selected_video: string | null;
}) {
  const pool = getPool();
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO conversations (id, messages, selected_image, selected_video, updated_at)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (id) DO UPDATE SET
         messages = EXCLUDED.messages,
         selected_image = EXCLUDED.selected_image,
         selected_video = EXCLUDED.selected_video,
         updated_at = now()`,
      [CONV_ID, JSON.stringify(payload.messages), payload.selected_image, payload.selected_video],
    );
  } catch (err) {
    console.error("[conversations] saveConversation failed:", (err as Error).message);
  }
}

// ── Phone-OTP accounts (users + sms_codes) ───────────────────────────────────
//
// Real per-user accounts. OTP codes are stored HASHED (never plaintext) with a
// per-attempt counter and a 5-minute expiry. All helpers degrade gracefully —
// if the DB is unconfigured or a query fails, they return null/false (with a
// server-side log) instead of throwing, so a request surfaces a clean error
// rather than a 500 loop.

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

// users.credits is BIGINT → pg returns it as a string. Normalise to a JS number
// so callers (and the UserRecord type) keep working unchanged.
function mapUser(row: Record<string, unknown> | undefined): UserRecord | null {
  if (!row) return null;
  return { ...(row as unknown as UserRecord), credits: Number((row as { credits?: unknown }).credits ?? 0) };
}

export async function findUserByPhone(phone: string): Promise<UserRecord | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `SELECT ${USER_COLUMNS} FROM users WHERE phone = $1`,
      [phone],
    );
    return mapUser(rows[0]);
  } catch (err) {
    console.error("[users] findUserByPhone failed:", (err as Error).message);
    return null;
  }
}

export async function findUserById(id: string): Promise<UserRecord | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `SELECT ${USER_COLUMNS} FROM users WHERE id = $1`,
      [id],
    );
    return mapUser(rows[0]);
  } catch (err) {
    console.error("[users] findUserById failed:", (err as Error).message);
    return null;
  }
}

/**
 * Find an existing user by phone, or create one. Handles the unique-violation
 * race (two concurrent verifies for a brand-new phone) by re-fetching on
 * insert error rather than surfacing the conflict.
 *
 * `isNew` is true ONLY when this call actually INSERTed the row (i.e. a genuine
 * first-time registration). It is false for an existing user and false when an
 * insert race re-fetches an already-created row — so callers can gate one-time
 * onboarding effects (e.g. referral rewards) on a real first sign-up.
 */
export async function findOrCreateUser(
  phone: string,
): Promise<{ user: UserRecord | null; isNew: boolean }> {
  const existing = await findUserByPhone(phone);
  if (existing) return { user: existing, isNew: false };

  const pool = getPool();
  if (!pool) return { user: null, isNew: false };

  try {
    const { rows } = await pool.query(
      `INSERT INTO users (phone) VALUES ($1) RETURNING ${USER_COLUMNS}`,
      [phone],
    );
    return { user: mapUser(rows[0]), isNew: true };
  } catch (err) {
    // Likely a unique-violation race — the row now exists, so re-fetch.
    // Not a new sign-up from THIS call → isNew=false (the row already existed).
    console.error("[users] insert failed, re-fetching:", (err as Error).message);
    return { user: await findUserByPhone(phone), isNew: false };
  }
}

/**
 * Update the user's nickname (个人中心 edit). Returns the updated row, or null
 * on failure. Only nickname is editable — phone/credits are not user-writable.
 */
export async function updateUserNickname(id: string, nickname: string): Promise<UserRecord | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE users SET nickname = $1 WHERE id = $2 RETURNING ${USER_COLUMNS}`,
      [nickname, id],
    );
    return mapUser(rows[0]);
  } catch (err) {
    console.error("[users] updateUserNickname failed:", (err as Error).message);
    return null;
  }
}

/**
 * Update the user's avatar (个人中心 头像). `avatarUrl` is a preset path
 * (`https://engintel-assets.oss-cn-beijing.aliyuncs.com/avatars/preset-NN.png`) or a fal CDN URL from `/api/upload` — the caller
 * (PUT /api/user/me) is responsible for validating it before persisting.
 * Returns the updated row, or null on failure.
 */
export async function updateUserAvatar(id: string, avatarUrl: string): Promise<UserRecord | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE users SET avatar_url = $1 WHERE id = $2 RETURNING ${USER_COLUMNS}`,
      [avatarUrl, id],
    );
    return mapUser(rows[0]);
  } catch (err) {
    console.error("[users] updateUserAvatar failed:", (err as Error).message);
    return null;
  }
}

export interface SmsCodeRow {
  id: string;
  code_hash: string;
  expires_at: string;
  attempts: number;
}

/** Insert a hashed OTP with a 5-minute expiry. Returns false on failure. */
export async function insertSmsCode(phone: string, codeHash: string): Promise<boolean> {
  const pool = getPool();
  if (!pool) return false;
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString(); // 5 min
  try {
    await pool.query(
      `INSERT INTO sms_codes (phone, code_hash, expires_at) VALUES ($1, $2, $3)`,
      [phone, codeHash, expiresAt],
    );
    return true;
  } catch (err) {
    console.error("[sms_codes] insert failed:", (err as Error).message);
    return false;
  }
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
  const pool = getPool();
  if (!pool) return { count: 0, lastSentAt: null };
  const since = new Date(Date.now() - windowMs).toISOString();
  try {
    const { rows } = await pool.query(
      `SELECT created_at FROM sms_codes WHERE phone = $1 AND created_at >= $2 ORDER BY created_at DESC`,
      [phone, since],
    );
    return {
      count: rows.length,
      lastSentAt: rows.length > 0 ? (rows[0] as { created_at: string }).created_at : null,
    };
  } catch (err) {
    console.error("[sms_codes] getRecentSmsActivity failed:", (err as Error).message);
    return { count: 0, lastSentAt: null };
  }
}

/** Latest unexpired code row for a phone (for verification). */
export async function getLatestUnexpiredSmsCode(phone: string): Promise<SmsCodeRow | null> {
  const pool = getPool();
  if (!pool) return null;
  const now = new Date().toISOString();
  try {
    const { rows } = await pool.query(
      `SELECT id, code_hash, expires_at, attempts FROM sms_codes
       WHERE phone = $1 AND expires_at > $2
       ORDER BY created_at DESC LIMIT 1`,
      [phone, now],
    );
    return (rows[0] as unknown as SmsCodeRow) ?? null;
  } catch (err) {
    console.error("[sms_codes] getLatestUnexpiredSmsCode failed:", (err as Error).message);
    return null;
  }
}

/** Increment the attempt counter on a wrong-code submission. */
export async function incrementSmsAttempts(id: string, current: number): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  try {
    await pool.query(`UPDATE sms_codes SET attempts = $1 WHERE id = $2`, [current + 1, id]);
  } catch (err) {
    console.error("[sms_codes] incrementSmsAttempts failed:", (err as Error).message);
  }
}

/** Invalidate a code after successful use (delete the row). */
export async function deleteSmsCode(id: string): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  try {
    await pool.query(`DELETE FROM sms_codes WHERE id = $1`, [id]);
  } catch (err) {
    console.error("[sms_codes] deleteSmsCode failed:", (err as Error).message);
  }
}

// ── WeChat OA login (users.openid + wechat_login_scenes) ─────────────────────
//
// Helpers for 微信公众号扫码关注登录. See `.team/contracts/wechat-oa-login.md`.
// All degrade gracefully (return null/false + log) when the DB is unconfigured.

/** Find a user by their WeChat openid. */
export async function findUserByOpenid(openid: string): Promise<UserRecord | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `SELECT ${USER_COLUMNS} FROM users WHERE openid = $1`,
      [openid],
    );
    return mapUser(rows[0]);
  } catch (err) {
    console.error("[users] findUserByOpenid failed:", (err as Error).message);
    return null;
  }
}

/** Create a phone-less WeChat user (openid required, unionid optional). */
export async function createWeChatUser(
  openid: string,
  unionid?: string | null,
): Promise<UserRecord | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `INSERT INTO users (openid, unionid) VALUES ($1, $2) RETURNING ${USER_COLUMNS}`,
      [openid, unionid ?? null],
    );
    return mapUser(rows[0]);
  } catch (err) {
    // Likely a unique-violation race on openid — re-fetch the now-existing row.
    console.error("[users] createWeChatUser failed, re-fetching:", (err as Error).message);
    return findUserByOpenid(openid);
  }
}

/** Attach (or update) a verified phone on a user. Returns the updated row. */
export async function attachPhoneToUser(
  id: string,
  phone: string,
): Promise<UserRecord | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE users SET phone = $1 WHERE id = $2 RETURNING ${USER_COLUMNS}`,
      [phone, id],
    );
    return mapUser(rows[0]);
  } catch (err) {
    console.error("[users] attachPhoneToUser failed:", (err as Error).message);
    return null;
  }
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
  const pool = getPool();
  if (!pool) return null;
  // Free the unique openid from the phone-less stub BEFORE attaching it to the
  // kept account — otherwise the UPDATE below violates uq_users_openid because
  // the stub still holds the same openid (this was the bind-phone 500 bug).
  // Null it (no FK issues) rather than delete-first, then best-effort delete after.
  if (deleteStubId && deleteStubId !== id) {
    try {
      await pool.query(
        `UPDATE users SET openid = NULL, unionid = NULL WHERE id = $1`,
        [deleteStubId],
      );
    } catch (err) {
      console.error("[users] stub openid clear failed:", (err as Error).message);
      return null;
    }
  }
  let kept: UserRecord | null;
  try {
    const { rows } = await pool.query(
      `UPDATE users SET openid = $1, unionid = $2 WHERE id = $3 RETURNING ${USER_COLUMNS}`,
      [openid, unionid, id],
    );
    kept = mapUser(rows[0]);
  } catch (err) {
    console.error("[users] attachOpenidToUser failed:", (err as Error).message);
    return null;
  }
  // Best-effort cleanup of the now-emptied stub (ignore FK failures — a phone-less,
  // openid-less, credit-less row is harmless).
  if (deleteStubId && deleteStubId !== id) {
    try {
      await pool.query(`DELETE FROM users WHERE id = $1`, [deleteStubId]);
    } catch (err) {
      console.error("[users] stub delete (best-effort) failed:", (err as Error).message);
    }
  }
  return kept;
}

/** Delete a user row (used by the bind-phone merge to remove a redundant stub). */
export async function deleteUser(id: string): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  try {
    await pool.query(`DELETE FROM users WHERE id = $1`, [id]);
  } catch (err) {
    console.error("[users] deleteUser failed:", (err as Error).message);
  }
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
  const pool = getPool();
  if (!pool) return false;
  try {
    await pool.query(
      `INSERT INTO wechat_login_scenes (scene, status, expires_at, ticket)
       VALUES ($1, 'pending', $2, $3)`,
      [scene, expiresAtISO, ticket ?? null],
    );
    return true;
  } catch (err) {
    console.error("[wechat_login_scenes] createLoginScene failed:", (err as Error).message);
    return false;
  }
}

/** Read a login scene row by its scene string. */
export async function getLoginScene(scene: string): Promise<LoginSceneRow | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `SELECT ${SCENE_COLUMNS} FROM wechat_login_scenes WHERE scene = $1`,
      [scene],
    );
    return (rows[0] as unknown as LoginSceneRow) ?? null;
  } catch (err) {
    console.error("[wechat_login_scenes] getLoginScene failed:", (err as Error).message);
    return null;
  }
}

/** Mark a scene authorized and bind the scanned openid + user. */
export async function authorizeScene(
  scene: string,
  openid: string,
  userId: string,
  isNewUser: boolean,
): Promise<boolean> {
  const pool = getPool();
  if (!pool) return false;
  try {
    const result = await pool.query(
      `UPDATE wechat_login_scenes
       SET status = 'authorized', openid = $1, user_id = $2, is_new_user = $3
       WHERE scene = $4
         AND status = 'pending'
         AND expires_at > now()`,
      [openid, userId, isNewUser, scene],
    );
    return result.rowCount === 1;
  } catch (err) {
    console.error("[wechat_login_scenes] authorizeScene failed:", (err as Error).message);
    return false;
  }
}

/** Authorize a scene only when it belongs to this deployment's database. */
export async function authorizeWeChatLoginEvent(
  scene: string,
  openid: string,
): Promise<boolean> {
  const loginScene = await getLoginScene(scene);
  if (
    !loginScene ||
    loginScene.status !== "pending" ||
    new Date(loginScene.expires_at).getTime() <= Date.now()
  ) {
    return false;
  }

  const user =
    (await findUserByOpenid(openid)) ?? (await createWeChatUser(openid));
  if (!user) return false;

  return authorizeScene(scene, openid, user.id, !user.phone);
}

/** Mark a scene consumed (single-use) after a successful authorized poll. */
export async function consumeScene(scene: string): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  try {
    await pool.query(
      `UPDATE wechat_login_scenes SET status = 'consumed' WHERE scene = $1`,
      [scene],
    );
  } catch (err) {
    console.error("[wechat_login_scenes] consumeScene failed:", (err as Error).message);
  }
}
