import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/pg";
import {
  SESSION_COOKIE_OPTS,
  signAccessSession,
  signUidSession,
  verifyAccessSession,
  verifyUidSession,
} from "@/lib/session-cookie";
import {
  evaluateSessionState,
  SESSION_REPLACED_MESSAGE,
  SESSION_UNAVAILABLE_MESSAGE,
  type SessionState,
} from "@/lib/session-state";

export { SESSION_REPLACED_MESSAGE, SESSION_UNAVAILABLE_MESSAGE } from "@/lib/session-state";

const SESSION_MAX_AGE = 60 * 60 * 24 * 7;

function isDevelopmentAuthBypassEnabled(): boolean {
  return process.env.NODE_ENV === "development" && process.env.DEV_AUTH_BYPASS === "1";
}

export interface ActiveRequestSession extends SessionState {
  kind: "user" | "access" | null;
  userId: string | null;
  accountKey: string | null;
}

export type ActiveUserSession = ActiveRequestSession;

export type LoginSceneSessionResult =
  | { ok: true; sessionId: string }
  | { ok: false; reason: "consumed" | "unavailable" };

function firstHeaderValue(value: string | null): string | null {
  if (!value) return null;
  const first = value.split(",")[0]?.trim();
  return first || null;
}

export function getRequestIp(req: NextRequest): string | null {
  return (
    firstHeaderValue(req.headers.get("x-forwarded-for")) ||
    firstHeaderValue(req.headers.get("x-real-ip")) ||
    firstHeaderValue(req.headers.get("cf-connecting-ip"))
  );
}

function requestMetadata(req: NextRequest): { userAgent: string | null; ip: string | null } {
  return {
    userAgent: req.headers.get("user-agent")?.slice(0, 500) || null,
    ip: getRequestIp(req),
  };
}

function unavailableSession(kind: "user" | "access", principal: string): ActiveRequestSession {
  return {
    kind,
    userId: kind === "user" ? principal : null,
    accountKey: kind === "access" ? principal : null,
    ok: false,
    status: 503,
    error: SESSION_UNAVAILABLE_MESSAGE,
    replaced: false,
  };
}

function identifiedSession(
  kind: "user" | "access",
  principal: string,
  state: SessionState,
): ActiveRequestSession {
  return {
    ...state,
    kind,
    userId: kind === "user" ? principal : null,
    accountKey: kind === "access" ? principal : null,
  };
}

function unauthenticatedSession(): ActiveRequestSession {
  return {
    kind: null,
    userId: null,
    accountKey: null,
    ...evaluateSessionState(null, null),
  };
}

export async function startUserSession(userId: string, req: NextRequest): Promise<string | null> {
  const pool = getPool();
  if (!pool) return null;

  const sessionId = randomUUID();
  const { userAgent, ip } = requestMetadata(req);
  try {
    const result = await pool.query(
      `UPDATE users
          SET active_session_id = $1,
              active_session_issued_at = now(),
              active_session_user_agent = $2,
              active_session_ip = $3
        WHERE id = $4`,
      [sessionId, userAgent, ip, userId],
    );
    return result.rowCount === 1 ? sessionId : null;
  } catch (err) {
    console.error("[user-session] startUserSession failed:", err instanceof Error ? err.message : String(err));
    return null;
  }
}

export async function startAccessSession(accountKey: string, req: NextRequest): Promise<string | null> {
  const pool = getPool();
  if (!pool) return null;

  const sessionId = randomUUID();
  const { userAgent, ip } = requestMetadata(req);
  try {
    await pool.query(
      `INSERT INTO access_sessions (
         account_key, active_session_id, active_session_issued_at,
         active_session_user_agent, active_session_ip
       ) VALUES ($1, $2, now(), $3, $4)
       ON CONFLICT (account_key) DO UPDATE SET
         active_session_id = EXCLUDED.active_session_id,
         active_session_issued_at = now(),
         active_session_user_agent = EXCLUDED.active_session_user_agent,
         active_session_ip = EXCLUDED.active_session_ip`,
      [accountKey, sessionId, userAgent, ip],
    );
    return sessionId;
  } catch (err) {
    console.error("[user-session] startAccessSession failed:", err instanceof Error ? err.message : String(err));
    return null;
  }
}

export async function claimLoginSceneAndStartUserSession(
  userId: string,
  scene: string,
  req: NextRequest,
): Promise<LoginSceneSessionResult> {
  const pool = getPool();
  if (!pool) return { ok: false, reason: "unavailable" };

  const sessionId = randomUUID();
  const { userAgent, ip } = requestMetadata(req);
  const client = await pool.connect().catch(() => null);
  if (!client) return { ok: false, reason: "unavailable" };

  let transactionOpen = false;
  try {
    await client.query("BEGIN");
    transactionOpen = true;
    const claim = await client.query(
      `UPDATE wechat_login_scenes
          SET status = 'consumed'
        WHERE scene = $1 AND status = 'authorized'
          AND expires_at > now()
        RETURNING scene`,
      [scene],
    );
    if (claim.rowCount !== 1) {
      await client.query("ROLLBACK");
      transactionOpen = false;
      return { ok: false, reason: "consumed" };
    }

    const user = await client.query(
      `UPDATE users
          SET active_session_id = $1,
              active_session_issued_at = now(),
              active_session_user_agent = $2,
              active_session_ip = $3
        WHERE id = $4`,
      [sessionId, userAgent, ip, userId],
    );
    if (user.rowCount !== 1) throw new Error("user_not_found");

    await client.query("COMMIT");
    transactionOpen = false;
    return { ok: true, sessionId };
  } catch (err) {
    if (transactionOpen) await client.query("ROLLBACK").catch(() => undefined);
    console.error(
      "[user-session] claimLoginSceneAndStartUserSession failed:",
      err instanceof Error ? err.message : String(err),
    );
    return { ok: false, reason: "unavailable" };
  } finally {
    client.release();
  }
}

export async function endRequestSession(req: NextRequest): Promise<boolean> {
  const userCookie =
    req.cookies.get("engintel_uid")?.value || req.cookies.get("szyqai_user_id")?.value;
  const accessCookie = req.cookies.get("engintel_access")?.value;
  const user = verifyUidSession(userCookie);
  const access = verifyAccessSession(accessCookie);

  if ((!user?.sessionId && !access) || (!userCookie && !accessCookie)) return true;

  const pool = getPool();
  if (!pool) return false;

  try {
    if (user?.sessionId) {
      await pool.query(
        `UPDATE users
            SET active_session_id = NULL,
                active_session_issued_at = NULL,
                active_session_user_agent = NULL,
                active_session_ip = NULL
          WHERE id = $1 AND active_session_id = $2`,
        [user.userId, user.sessionId],
      );
    }
    if (access) {
      await pool.query(
        `DELETE FROM access_sessions
          WHERE account_key = $1 AND active_session_id = $2`,
        [access.accountKey, access.sessionId],
      );
    }
    return true;
  } catch (err) {
    console.error("[user-session] endRequestSession failed:", err instanceof Error ? err.message : String(err));
    return false;
  }
}

function setGateCookie(res: NextResponse): void {
  res.cookies.set("szyqai_auth", "valid", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
}

export function setUserSessionCookies(res: NextResponse, userId: string, sessionId: string): void {
  setGateCookie(res);
  res.cookies.set("engintel_uid", signUidSession(userId, sessionId), SESSION_COOKIE_OPTS);
  res.cookies.set("engintel_access", "", { expires: new Date(0), path: "/" });
}

export function setAccessSessionCookies(
  res: NextResponse,
  accountKey: string,
  sessionId: string,
): void {
  setGateCookie(res);
  res.cookies.set("engintel_access", signAccessSession(accountKey, sessionId), SESSION_COOKIE_OPTS);
  res.cookies.set("engintel_uid", "", { expires: new Date(0), path: "/" });
  res.cookies.set("szyqai_user_id", "", { expires: new Date(0), path: "/" });
}

export function clearUserSessionCookies(res: NextResponse): void {
  for (const name of ["szyqai_auth", "engintel_uid", "szyqai_user_id", "engintel_access"]) {
    res.cookies.set(name, "", { expires: new Date(0), path: "/" });
  }
}

export async function resolveActiveUserSession(req: NextRequest): Promise<ActiveUserSession> {
  const signed =
    req.cookies.get("engintel_uid")?.value || req.cookies.get("szyqai_user_id")?.value;
  const parsed = verifyUidSession(signed);
  if (!parsed?.userId) return unauthenticatedSession();
  if (!parsed.sessionId) {
    if (isDevelopmentAuthBypassEnabled()) {
      return identifiedSession("user", parsed.userId, {
        ok: true,
        status: 200,
        error: null,
        replaced: false,
      });
    }
    return identifiedSession("user", parsed.userId, evaluateSessionState(null, "legacy"));
  }

  const pool = getPool();
  if (!pool) return unavailableSession("user", parsed.userId);
  try {
    const { rows } = await pool.query(
      `SELECT active_session_id FROM users
        WHERE id = $1
          AND active_session_issued_at > now() - interval '7 days'`,
      [parsed.userId],
    );
    return identifiedSession(
      "user",
      parsed.userId,
      evaluateSessionState(parsed.sessionId, rows[0]?.active_session_id ?? null),
    );
  } catch (err) {
    console.error("[user-session] resolveActiveUserSession failed:", err instanceof Error ? err.message : String(err));
    return unavailableSession("user", parsed.userId);
  }
}

export async function resolveActiveAccessSession(req: NextRequest): Promise<ActiveRequestSession> {
  const parsed = verifyAccessSession(req.cookies.get("engintel_access")?.value);
  if (!parsed) return unauthenticatedSession();

  const pool = getPool();
  if (!pool) return unavailableSession("access", parsed.accountKey);
  try {
    const { rows } = await pool.query(
      `SELECT active_session_id FROM access_sessions
        WHERE account_key = $1
          AND active_session_issued_at > now() - interval '7 days'`,
      [parsed.accountKey],
    );
    return identifiedSession(
      "access",
      parsed.accountKey,
      evaluateSessionState(parsed.sessionId, rows[0]?.active_session_id ?? null),
    );
  } catch (err) {
    console.error("[user-session] resolveActiveAccessSession failed:", err instanceof Error ? err.message : String(err));
    return unavailableSession("access", parsed.accountKey);
  }
}

export async function resolveRequestSession(req: NextRequest): Promise<ActiveRequestSession> {
  const hasUserCookie = Boolean(
    req.cookies.get("engintel_uid")?.value || req.cookies.get("szyqai_user_id")?.value,
  );
  if (hasUserCookie) return resolveActiveUserSession(req);
  if (req.cookies.get("engintel_access")?.value) return resolveActiveAccessSession(req);
  return unauthenticatedSession();
}

export function inactiveSessionResponse(session: ActiveRequestSession): NextResponse {
  const res = NextResponse.json(
    { error: session.error || "未登录" },
    { status: session.status || 401 },
  );
  if (session.replaced || session.status === 401) clearUserSessionCookies(res);
  return res;
}
