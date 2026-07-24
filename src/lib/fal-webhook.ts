import { createHash, createPublicKey, verify } from "node:crypto";

interface FalJwk {
  kty?: string;
  crv?: string;
  x?: string;
}

interface JwksCache {
  loadedAt: number;
  keys: FalJwk[];
}

const FAL_JWKS_URL = "https://rest.fal.ai/.well-known/jwks.json";
const FAL_WEBHOOK_MAX_SKEW_SECONDS = 5 * 60;
const JWKS_CACHE_MS = 24 * 60 * 60 * 1000;
let jwksCache: JwksCache | null = null;

async function falWebhookKeys(): Promise<FalJwk[]> {
  if (jwksCache && Date.now() - jwksCache.loadedAt < JWKS_CACHE_MS) {
    return jwksCache.keys;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_000);
  try {
    const response = await fetch(FAL_JWKS_URL, { signal: controller.signal });
    if (!response.ok) throw new Error(`Fal JWKS returned ${response.status}`);
    const body = await response.json() as { keys?: FalJwk[] };
    const keys = Array.isArray(body.keys) ? body.keys : [];
    if (keys.length === 0) throw new Error("Fal JWKS contained no keys");
    jwksCache = { loadedAt: Date.now(), keys };
    return keys;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Validates Fal's signed webhook envelope against its cached Ed25519 JWKS.
 * The caller must pass the untouched raw request body, before JSON parsing.
 */
export async function verifyFalWebhookSignature(
  headers: Headers,
  body: Buffer,
): Promise<{ valid: true; requestId: string } | { valid: false }> {
  const requestId = headers.get("x-fal-webhook-request-id") || "";
  const userId = headers.get("x-fal-webhook-user-id") || "";
  const timestamp = headers.get("x-fal-webhook-timestamp") || "";
  const signatureHex = headers.get("x-fal-webhook-signature") || "";
  const timestampValue = Number(timestamp);
  if (
    !requestId
    || !userId
    || !signatureHex
    || !Number.isFinite(timestampValue)
    || Math.abs(Math.floor(Date.now() / 1000) - timestampValue) > FAL_WEBHOOK_MAX_SKEW_SECONDS
  ) {
    return { valid: false };
  }

  let signature: Buffer;
  try {
    signature = Buffer.from(signatureHex, "hex");
    if (signature.length === 0) return { valid: false };
  } catch {
    return { valid: false };
  }
  const digest = createHash("sha256").update(body).digest("hex");
  const message = Buffer.from([requestId, userId, timestamp, digest].join("\n"), "utf8");

  try {
    const keys = await falWebhookKeys();
    for (const candidate of keys) {
      if (candidate.kty !== "OKP" || candidate.crv !== "Ed25519" || !candidate.x) continue;
      const publicKey = createPublicKey({
        key: { kty: "OKP", crv: "Ed25519", x: candidate.x },
        format: "jwk",
      });
      if (verify(null, message, publicKey, signature)) {
        return { valid: true, requestId };
      }
    }
  } catch (error) {
    console.error("[fal webhook] signature verification failed:", String(error));
  }
  return { valid: false };
}
