import crypto from "crypto";
import { getPool } from "@/lib/pg";
import { PublicApiError } from "@/lib/public-api/contracts";

export const PUBLIC_MEDIA_POSTER_WRITE_SCOPE = "media.poster.write";
export const PUBLIC_MEDIA_VIDEO_WRITE_SCOPE = "media.video.write";
export const PUBLIC_MEDIA_JOBS_READ_SCOPE = "media.jobs.read";

export interface PublicApiPrincipal {
  clientId: string;
  clientSlug: string;
  principalType: "user" | "access" | null;
  principalId: string | null;
  scopes: readonly string[];
}

function hashApiKey(value: string): Buffer {
  return crypto.createHash("sha256").update(value).digest();
}

function keyPrefix(value: string): string {
  return value.slice(0, Math.min(value.length, 18));
}

function invalidKey(): PublicApiError {
  return new PublicApiError("AIVO_API_KEY_INVALID", 401, "AIVO API key is invalid");
}

function bearerToken(headers: Headers): string {
  const authorization = headers.get("authorization")?.trim() ?? "";
  const match = /^Bearer ([^\s]+)$/i.exec(authorization);
  if (!match || !match[1].startsWith("aivo_live_")) throw invalidKey();
  return match[1];
}

export async function requirePublicApiPrincipal(headers: Headers): Promise<PublicApiPrincipal> {
  const token = bearerToken(headers);
  const pool = getPool();
  if (!pool) {
    throw new PublicApiError(
      "AIVO_CONFIGURATION_MISSING",
      503,
      "AIVO public API database is not configured",
    );
  }

  const presentedHash = hashApiKey(token);
  const { rows } = await pool.query<{
    client_id: string;
    client_slug: string;
    principal_type: "user" | "access" | null;
    principal_id: string | null;
    key_hash: string;
    scopes: string[];
  }>(
    `SELECT c.id AS client_id, c.slug AS client_slug,
            c.principal_type, c.principal_id, k.key_hash, k.scopes
       FROM public_api_keys k
       INNER JOIN api_clients c ON c.id = k.client_id
      WHERE k.prefix = $1
        AND k.revoked_at IS NULL
        AND (k.expires_at IS NULL OR k.expires_at > now())
        AND c.revoked_at IS NULL`,
    [keyPrefix(token)],
  );

  for (const row of rows) {
    const storedHash = Buffer.from(row.key_hash, "hex");
    if (
      storedHash.length === presentedHash.length &&
      crypto.timingSafeEqual(storedHash, presentedHash)
    ) {
      void pool.query(
        `UPDATE public_api_keys SET last_used_at = now() WHERE key_hash = $1`,
        [row.key_hash],
      ).catch(() => undefined);
      return {
        clientId: row.client_id,
        clientSlug: row.client_slug,
        principalType: row.principal_type,
        principalId: row.principal_id,
        scopes: Array.isArray(row.scopes) ? row.scopes : [],
      };
    }
  }
  throw invalidKey();
}

export function requirePublicApiScope(principal: PublicApiPrincipal, scope: string): void {
  if (!principal.scopes.includes(scope)) {
    throw new PublicApiError(
      "AIVO_API_SCOPE_DENIED",
      403,
      "AIVO API key does not have the required scope",
    );
  }
}

export function requireAnyPublicApiScope(
  principal: PublicApiPrincipal,
  scopes: readonly string[],
): void {
  if (scopes.some((scope) => principal.scopes.includes(scope))) return;
  throw new PublicApiError(
    "AIVO_API_SCOPE_DENIED",
    403,
    "AIVO API key does not have a media write scope",
  );
}

export function hashPublicApiKey(rawKey: string): string {
  return hashApiKey(rawKey).toString("hex");
}

export function publicApiKeyPrefix(rawKey: string): string {
  return keyPrefix(rawKey);
}
