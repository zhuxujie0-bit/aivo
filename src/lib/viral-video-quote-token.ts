import { createHmac, timingSafeEqual } from "node:crypto";

function quoteSecret(): string {
  const secret =
    process.env.VIRAL_VIDEO_QUOTE_SECRET ||
    process.env.MEDIA_PROXY_SECRET ||
    process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("Viral video quote signing secret is not configured");
  }
  return secret;
}

function signature(encodedPayload: string): Buffer {
  return createHmac("sha256", quoteSecret()).update(encodedPayload).digest();
}

export function signViralVideoQuotePayload(payload: string): string {
  const encodedPayload = Buffer.from(payload, "utf8").toString("base64url");
  const encodedSignature = signature(encodedPayload).toString("base64url");
  return `${encodedPayload}.${encodedSignature}`;
}

export function openViralVideoQuotePayload(token: string): string | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
    const actual = Buffer.from(parts[1], "base64url");
    const expected = signature(parts[0]);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      return null;
    }
    return Buffer.from(parts[0], "base64url").toString("utf8");
  } catch {
    return null;
  }
}
