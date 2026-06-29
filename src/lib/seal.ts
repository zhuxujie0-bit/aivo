// ──────────────────────────────────────────────────────────────────────────
// seal/open — authenticated encryption for short server-minted strings.
//
// Used to hide anything we hand to the browser that would otherwise reveal a
// provider: the media-proxy URL payload (a provider CDN url) and the video
// poll token (a model/provider blob). The browser sees an opaque token and
// CANNOT read or forge it — only this server, holding MEDIA_PROXY_SECRET, can.
//
// Why encryption, not just base64/HMAC: base64 is reversible (anyone decodes it
// back to "fal.media/…"), and HMAC only stops tampering, not reading. AES-GCM
// hides the content AND authenticates it.
//
// Deterministic (convergent) IV: the IV is derived from the plaintext, so the
// SAME url always seals to the SAME token. That keeps proxied <img>/<video>
// `src` URLs stable across renders → the browser/CDN can cache them instead of
// re-fetching (and re-hitting a possibly-expired provider url) every load.
// ──────────────────────────────────────────────────────────────────────────
import { createCipheriv, createDecipheriv, createHmac, createHash } from "node:crypto";

// 32-byte key derived from the env secret. NO fallback default — a guessable
// key would make the encryption worthless and let anyone forge tokens. If the
// secret is unset, seal/open fail closed (callers treat that as "can't proxy").
function key(): Buffer {
  const secret = process.env.MEDIA_PROXY_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("MEDIA_PROXY_SECRET is not configured");
  }
  return createHash("sha256").update(secret).digest();
}

/** Encrypt a short string into a URL-safe opaque token. Throws if no secret. */
export function seal(plaintext: string): string {
  const k = key();
  // Convergent IV: HMAC(key, plaintext) truncated to 12 bytes. Same input →
  // same IV → same token (safe here: we're hiding the value, not whether two
  // identical values match).
  const iv = createHmac("sha256", k).update(plaintext).digest().subarray(0, 12);
  const cipher = createCipheriv("aes-256-gcm", k, iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ct]).toString("base64url");
}

/** Decrypt a token back to its string. Returns null on any tampering/failure. */
export function open(token: string): string | null {
  try {
    const k = key();
    const buf = Buffer.from(token, "base64url");
    if (buf.length < 12 + 16 + 1) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const ct = buf.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", k, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** True when the secret is configured (so callers can degrade gracefully). */
export function isSealConfigured(): boolean {
  const secret = process.env.MEDIA_PROXY_SECRET;
  return !!secret && secret.length >= 16;
}
