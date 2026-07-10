// 会话身份 cookie 的签名 / 验签 —— engintel_uid 不再是「明文可伪造的 user.id」。
//
// 背景（漏洞）：proxy.ts 只校验 szyqai_auth=valid 这个【全站共享常量】，不携带任何
// 用户身份；真正的「我是谁 / 扣谁的费」来自 engintel_uid cookie。过去它是一个明文 UUID，
// 任何已登录用户都能伪造 `Cookie: szyqai_auth=valid; engintel_uid=<受害者 id>` 来冒用、
// 消耗对方算力。httpOnly 拦不住这种攻击（它只挡浏览器 JS 读取，不挡手搓的 HTTP 请求）。
//
// 修复：用服务端密钥 SESSION_SECRET 对 userId 做 HMAC-SHA256 签名，cookie 形如
//   `<userId>.<base64url(hmac)>`
// 读取方必须验签（常量时间比较）才认这个 userId，否则一律当「未登录」(null)。
// 攻击者没有 SESSION_SECRET，无法为任意 userId 伪造合法签名。
//
// 仅服务端使用（Node crypto）。SESSION_SECRET 必须在生产环境 /opt/engintel/.env 设置。

import { createHmac, timingSafeEqual } from "crypto";

const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 天 —— 与各登录路由的会话时长一致。

// 所有写 engintel_uid 的地方共用同一套 cookie 选项，保证三处签发完全一致（复用胜过复制）。
// secure 仅在生产开启：本地 http dev 下若强制 secure，浏览器不会回传 cookie。
export const SESSION_COOKIE_OPTS = {
  httpOnly: true as const,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_MAX_AGE,
};

// 防止「未配置 SESSION_SECRET」时刷屏，只告警一次。
let warnedMissingSecret = false;

function getSecret(): string | null {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    if (!warnedMissingSecret) {
      warnedMissingSecret = true;
      // 失败关闭（fail closed）：没有密钥就无法验签，所有身份一律按未登录处理。
      // 绝不在缺密钥时「放行未签名 cookie」——那等于把漏洞原样留着。
      console.error(
        "[session-cookie] SESSION_SECRET 未设置：身份 cookie 无法签发/验签，" +
          "所有用户将被视为未登录。请在 /opt/engintel/.env 配置 SESSION_SECRET 后重启。",
      );
    }
    return null;
  }
  return secret;
}

// userId 的 HMAC-SHA256，base64url 编码（去掉 = +/，URL/cookie 安全）。
function hmacPayload(payload: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
}

function hmac(userId: string, secret: string): string {
  return hmacPayload(userId, secret);
}

function hmacSession(userId: string, sessionId: string, secret: string): string {
  return hmacPayload(`${userId}:${sessionId}`, secret);
}

export interface VerifiedUidSession {
  userId: string;
  sessionId: string | null;
  legacy: boolean;
}

export interface VerifiedAccessSession {
  accountKey: string;
  sessionId: string;
}

/**
 * 给 userId 签名，返回写入 engintel_uid 的值：`<userId>.<sig>`。
 * 未配置 SESSION_SECRET 时返回原始 userId（fail-closed：读取方验签会失败 → 当未登录）。
 * 正常生产环境密钥已设置，这里始终返回带签名的值。
 */
export function signUid(userId: string): string {
  const secret = getSecret();
  if (!secret) return userId; // 无密钥则签不出有效签名；读取方一律拒绝。
  return `${userId}.${hmac(userId, secret)}`;
}

/**
 * 给 userId + per-login sessionId 签名。新登录会写入这个格式：
 *   `<userId>.<sessionId>.<sig>`
 */
export function signUidSession(userId: string, sessionId: string): string {
  const secret = getSecret();
  if (!secret) return `${userId}.${sessionId}`;
  return `${userId}.${sessionId}.${hmacSession(userId, sessionId, secret)}`;
}

export function signAccessSession(accountKey: string, sessionId: string): string {
  const secret = getSecret();
  const encodedKey = Buffer.from(accountKey, "utf8").toString("base64url");
  if (!secret) return `${encodedKey}.${sessionId}`;
  const signature = hmacPayload(`access:${encodedKey}:${sessionId}`, secret);
  return `${encodedKey}.${sessionId}.${signature}`;
}

/**
 * 验签：仅当签名匹配时返回 userId，否则返回 null（缺失/格式错/篡改/无密钥均为 null）。
 * 使用 crypto.timingSafeEqual 做常量时间比较，避免时序侧信道。
 */
export function verifyUid(value: string | null | undefined): string | null {
  const parsed = verifyUidSession(value);
  return parsed?.userId ?? null;
}

/**
 * 验签并解析 sessionId。兼容旧 `<userId>.<sig>` 格式，但 legacy=true 且
 * sessionId=null；单设备门禁会拒绝旧 cookie 并要求重新登录。
 */
export function verifyUidSession(value: string | null | undefined): VerifiedUidSession | null {
  if (!value) return null;

  const secret = getSecret();
  if (!secret) return null; // 失败关闭：没密钥就谁都不认。

  const parts = value.split(".");
  if (parts.length === 2) {
    const [userId, providedSig] = parts;
    if (!userId || !providedSig) return null;
    const expectedSig = hmac(userId, secret);
    const a = Buffer.from(providedSig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length) return null;
    if (!timingSafeEqual(a, b)) return null;
    return { userId, sessionId: null, legacy: true };
  }

  if (parts.length !== 3) return null;

  const [userId, sessionId, providedSig] = parts;
  if (!userId || !sessionId || !providedSig) return null;
  const expectedSig = hmacSession(userId, sessionId, secret);

  // 常量时间比较：长度不同直接判否（timingSafeEqual 要求等长 Buffer）。
  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length) return null;
  if (!timingSafeEqual(a, b)) return null;

  return { userId, sessionId, legacy: false };
}

export function verifyAccessSession(
  value: string | null | undefined,
): VerifiedAccessSession | null {
  if (!value) return null;
  const secret = getSecret();
  if (!secret) return null;

  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [encodedKey, sessionId, providedSig] = parts;
  if (!encodedKey || !sessionId || !providedSig) return null;

  const expectedSig = hmacPayload(`access:${encodedKey}:${sessionId}`, secret);
  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const accountKey = Buffer.from(encodedKey, "base64url").toString("utf8");
    if (!accountKey) return null;
    return { accountKey, sessionId };
  } catch {
    return null;
  }
}
