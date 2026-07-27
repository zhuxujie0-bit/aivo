import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";

// ── 后台管理员认证 ───────────────────────────────────────────────────────────
//
// 与普通用户账号完全隔离：独立 env 凭据 + HMAC 签名 cookie。
// 普通用户的 szyqai_auth cookie 不授予任何后台权限。
//
// 防御纵深：proxy.ts 在边缘网关拦一道；每个 /api/admin/* handler 还要再调
// requireAdmin() 服务端复核一次 cookie —— 不依赖单点。

export const ADMIN_COOKIE = "engintel_admin";
// 12 小时
export const ADMIN_SESSION_MAX_AGE = 60 * 60 * 12;

const DEFAULT_USERNAME = "admin";
const ADMIN_SESSION_VERSION = "v1";

function adminSessionSecret(): string | null {
  return (
    process.env.ADMIN_SESSION_SECRET
    || process.env.SESSION_SECRET
    || process.env.ADMIN_PASSWORD
    || null
  );
}

function adminSessionMessage(expiresAt: number): string {
  return `aivo-admin:${ADMIN_SESSION_VERSION}:${expiresAt}`;
}

/** 恒定时间字符串比较，避免计时侧信道。长度不同也安全返回 false。 */
function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) {
    // 仍跑一次比较以减少长度泄漏；结果一定 false。
    crypto.timingSafeEqual(ab, ab);
    return false;
  }
  return crypto.timingSafeEqual(ab, bb);
}

/**
 * 校验后台登录凭据。username 可选（默认 "admin"，由 ADMIN_USERNAME 覆盖）。
 * ADMIN_PASSWORD 未配置 → 一律拒绝（不允许空密码登录）。
 */
export function verifyAdminCredentials(username: unknown, password: unknown): boolean {
  const expectedPassword = process.env.ADMIN_PASSWORD;
  if (!expectedPassword) return false;
  if (typeof password !== "string") return false;

  const expectedUsername = process.env.ADMIN_USERNAME || DEFAULT_USERNAME;
  // username 缺省时按默认名放行（仅校验密码），传了就必须匹配。
  const providedUsername =
    typeof username === "string" && username.length > 0 ? username : expectedUsername;

  return safeEqual(providedUsername, expectedUsername) && safeEqual(password, expectedPassword);
}

export function createAdminSessionCookie(now = Date.now()): string | null {
  const secret = adminSessionSecret();
  if (!secret) return null;
  const expiresAt = Math.floor(now / 1000) + ADMIN_SESSION_MAX_AGE;
  const signature = crypto
    .createHmac("sha256", secret)
    .update(adminSessionMessage(expiresAt))
    .digest("hex");
  return `${ADMIN_SESSION_VERSION}.${expiresAt}.${signature}`;
}

export function verifyAdminSessionCookie(
  value: string | undefined,
  now = Date.now(),
): boolean {
  if (!value) return false;
  const secret = adminSessionSecret();
  if (!secret) return false;
  const [version, rawExpiresAt, presentedSignature, ...rest] = value.split(".");
  if (
    rest.length > 0
    || version !== ADMIN_SESSION_VERSION
    || !/^\d+$/.test(rawExpiresAt ?? "")
    || !/^[a-f0-9]{64}$/.test(presentedSignature ?? "")
  ) {
    return false;
  }
  const expiresAt = Number(rawExpiresAt);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(now / 1000)) {
    return false;
  }
  const expectedSignature = crypto
    .createHmac("sha256", secret)
    .update(adminSessionMessage(expiresAt))
    .digest("hex");
  return safeEqual(presentedSignature, expectedSignature);
}

/** 该请求是否携带有效的后台 cookie。 */
export function hasAdminCookie(req: NextRequest): boolean {
  return verifyAdminSessionCookie(req.cookies.get(ADMIN_COOKIE)?.value);
}

/**
 * 在每个 /api/admin/* handler 顶部调用。若未认证返回 401 Response，
 * 否则返回 null（放行）。用法：
 *   const denied = requireAdmin(req); if (denied) return denied;
 */
export function requireAdmin(req: NextRequest): NextResponse | null {
  if (hasAdminCookie(req)) return null;
  return NextResponse.json({ error: "未授权" }, { status: 401 });
}
