import { createHmac, timingSafeEqual } from "crypto";

export interface WeChatLoginRelayPayload {
  scene: string;
  openid: string;
  timestamp: number;
}

const MAX_RELAY_AGE_MS = 5 * 60 * 1000;
const DEFAULT_DEV_RELAY_URL =
  "https://dev.szyqai.com/api/auth/wechat/relay";

function relayMessage(payload: WeChatLoginRelayPayload): string {
  return `${payload.scene}\n${payload.openid}\n${payload.timestamp}`;
}

export function signWeChatLoginRelay(
  payload: WeChatLoginRelayPayload,
  secret: string,
): string {
  return createHmac("sha256", secret).update(relayMessage(payload)).digest("hex");
}

export function verifyWeChatLoginRelay(
  payload: WeChatLoginRelayPayload,
  signature: string,
  secret: string,
  now = Date.now(),
): boolean {
  if (!secret || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  if (!Number.isFinite(payload.timestamp)) return false;
  if (Math.abs(now - payload.timestamp) > MAX_RELAY_AGE_MS) return false;

  const expected = signWeChatLoginRelay(payload, secret);
  return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(signature, "hex"));
}

export async function relayWeChatLoginEvent(
  scene: string,
  openid: string,
): Promise<boolean> {
  const secret = process.env.WECHAT_OA_TOKEN ?? "";
  if (!secret) return false;

  const payload: WeChatLoginRelayPayload = {
    scene,
    openid,
    timestamp: Date.now(),
  };
  const signature = signWeChatLoginRelay(payload, secret);
  const relayUrl =
    process.env.WECHAT_LOGIN_DEV_RELAY_URL?.trim() || DEFAULT_DEV_RELAY_URL;

  try {
    const response = await fetch(relayUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-WeChat-Relay-Signature": signature,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(3_000),
    });
    return response.ok;
  } catch (err) {
    console.error(
      "[wechat/relay] forwarding failed:",
      err instanceof Error ? err.message : String(err),
    );
    return false;
  }
}
