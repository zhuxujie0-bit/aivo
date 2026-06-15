import { createHash } from "crypto";

/**
 * 微信公众号 (WeChat Official Account) server helpers — scan-to-follow login.
 *
 * Plaintext (明文) mode only for now. Safe mode (安全模式, AES) is NOT implemented;
 * see the `// TODO: 安全模式 AES decrypt` markers and the contract at
 * `.team/contracts/wechat-oa-login.md`.
 *
 * Outbound calls hit api.weixin.qq.com only (stable_token + qrcode/create) and
 * require the server's egress IP to be on the OA's IP白名单.
 *
 * Env (server-only): WECHAT_OA_APPID, WECHAT_OA_SECRET, WECHAT_OA_TOKEN,
 * and (future safe mode) WECHAT_OA_AESKEY.
 */

// ── Access token (stable_token) with an in-process cache ─────────────────────
//
// Module-level cache per server instance. On Vercel each function instance has
// its own memory, so this is best-effort (a few extra token calls under load);
// well within WeChat's 10k/min limit. We refresh 5 minutes early.

let tokenCache: { token: string; exp: number } | null = null;

export async function getAccessToken(): Promise<string> {
  const appid = process.env.WECHAT_OA_APPID;
  const secret = process.env.WECHAT_OA_SECRET;
  if (!appid || !secret) {
    throw new Error("wechat: missing WECHAT_OA_APPID / WECHAT_OA_SECRET");
  }

  if (tokenCache && Date.now() < tokenCache.exp - 5 * 60_000) {
    return tokenCache.token;
  }

  const r = await fetch("https://api.weixin.qq.com/cgi-bin/stable_token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "client_credential",
      appid,
      secret,
      force_refresh: false,
    }),
  });
  const j = (await r.json()) as { access_token?: string; expires_in?: number };
  if (!j.access_token) {
    throw new Error(`wechat token error: ${JSON.stringify(j)}`);
  }
  tokenCache = {
    token: j.access_token,
    exp: Date.now() + (j.expires_in ?? 7200) * 1000,
  };
  return tokenCache.token;
}

// ── Parametric login QR (QR_STR_SCENE) ───────────────────────────────────────

export async function createLoginQr(
  scene: string,
): Promise<{ ticket: string; qrUrl: string }> {
  const token = await getAccessToken();
  const r = await fetch(
    `https://api.weixin.qq.com/cgi-bin/qrcode/create?access_token=${encodeURIComponent(token)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expire_seconds: 600,
        action_name: "QR_STR_SCENE",
        action_info: { scene: { scene_str: scene } },
      }),
    },
  );
  const j = (await r.json()) as { ticket?: string; url?: string; errcode?: number; errmsg?: string };
  if (!j.ticket) {
    throw new Error(`wechat qrcode error: ${JSON.stringify(j)}`);
  }
  const qrUrl =
    "https://mp.weixin.qq.com/cgi-bin/showqrcode?ticket=" +
    encodeURIComponent(j.ticket);
  return { ticket: j.ticket, qrUrl };
}

// ── Callback signature verification ──────────────────────────────────────────

/**
 * Verify the WeChat server-config signature on both the GET handshake and POST
 * pushes: SHA1 of the lexicographically-sorted [token, timestamp, nonce].
 */
export function verifyWeChatSignature(
  token: string,
  signature: string,
  timestamp: string,
  nonce: string,
): boolean {
  if (!token || !signature) return false;
  const hash = createHash("sha1")
    .update([token, timestamp, nonce].sort().join(""))
    .digest("hex");
  return hash === signature;
}

// ── XML parsing (plaintext mode) ─────────────────────────────────────────────

export interface WeChatEvent {
  MsgType?: string;
  Event?: string;
  EventKey?: string;
  FromUserName?: string;
  Ticket?: string;
}

/**
 * Extract the handful of fields we care about from a WeChat event XML body.
 * CDATA-tolerant per-field regex — no new dependency. Returns a plain object;
 * missing fields are simply undefined.
 */
export function parseWeChatXml(xml: string): WeChatEvent {
  const pick = (tag: string): string | undefined => {
    // matches <Tag><![CDATA[value]]></Tag> or <Tag>value</Tag>
    const re = new RegExp(
      `<${tag}>\\s*(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([\\s\\S]*?))\\s*</${tag}>`,
    );
    const m = xml.match(re);
    if (!m) return undefined;
    return (m[1] ?? m[2] ?? "").trim();
  };
  return {
    MsgType: pick("MsgType"),
    Event: pick("Event"),
    EventKey: pick("EventKey"),
    FromUserName: pick("FromUserName"),
    Ticket: pick("Ticket"),
  };
}
