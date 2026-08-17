import crypto from "crypto";
import { getPool } from "@/lib/pg";
import {
  hashPublicApiKey,
  publicApiKeyPrefix,
  PUBLIC_MEDIA_JOBS_READ_SCOPE,
  PUBLIC_MEDIA_POSTER_WRITE_SCOPE,
  PUBLIC_MEDIA_VIDEO_WRITE_SCOPE,
} from "@/lib/public-api/service-auth";

const KEY_PREFIX = "aivo_live_";
const DEFAULT_SCOPES = [
  PUBLIC_MEDIA_POSTER_WRITE_SCOPE,
  PUBLIC_MEDIA_VIDEO_WRITE_SCOPE,
  PUBLIC_MEDIA_JOBS_READ_SCOPE,
] as const;

export type AccountApiPrincipal = {
  type: "user" | "access";
  id: string;
};

export type AccountApiKeyMetadata = {
  exists: boolean;
  prefix: string | null;
  last4: string | null;
  createdAt: string | null;
};

export class AccountApiKeyError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "AccountApiKeyError";
  }
}

function requirePool() {
  const pool = getPool();
  if (!pool) {
    throw new AccountApiKeyError(503, "API 密钥数据库未配置，请联系管理员");
  }
  return pool;
}

function principalSlug(principal: AccountApiPrincipal): string {
  const digest = crypto
    .createHash("sha256")
    .update(`${principal.type}:${principal.id}`)
    .digest("hex")
    .slice(0, 24);
  return `account-${principal.type}-${digest}`;
}

function translateDatabaseError(error: unknown): never {
  const dbError = error as { code?: string };
  if (dbError?.code === "42P01" || dbError?.code === "42703") {
    throw new AccountApiKeyError(503, "API 密钥服务尚未初始化，请联系管理员");
  }
  throw error;
}

export async function getAccountApiKeyMetadata(
  principal: AccountApiPrincipal,
): Promise<AccountApiKeyMetadata> {
  const pool = requirePool();
  try {
    const { rows } = await pool.query<{
      prefix: string;
      last4: string;
      created_at: Date | string;
    }>(
      `SELECT k.prefix, k.last4, k.created_at
         FROM api_clients c
         INNER JOIN public_api_keys k ON k.client_id = c.id
        WHERE c.principal_type = $1
          AND c.principal_id = $2
          AND c.revoked_at IS NULL
          AND k.revoked_at IS NULL
          AND (k.expires_at IS NULL OR k.expires_at > now())
        ORDER BY k.created_at DESC
        LIMIT 1`,
      [principal.type, principal.id],
    );
    const row = rows[0];
    if (!row) return { exists: false, prefix: null, last4: null, createdAt: null };
    const createdAt =
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : new Date(row.created_at).toISOString();
    return {
      exists: true,
      prefix: row.prefix,
      last4: row.last4,
      createdAt,
    };
  } catch (error) {
    translateDatabaseError(error);
  }
}

export async function rotateAccountApiKey(
  principal: AccountApiPrincipal,
): Promise<{ key: string; prefix: string; last4: string; createdAt: string }> {
  const pool = requirePool();
  const key = `${KEY_PREFIX}${crypto.randomBytes(32).toString("base64url")}`;
  const prefix = publicApiKeyPrefix(key);
  const last4 = key.slice(-4);
  const createdAt = new Date().toISOString();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const clientResult = await client.query<{ id: string }>(
      `INSERT INTO api_clients (
         slug, display_name, principal_type, principal_id, revoked_at, updated_at
       ) VALUES ($1, $2, $3, $4, NULL, now())
       ON CONFLICT (principal_type, principal_id)
       WHERE principal_type IS NOT NULL AND principal_id IS NOT NULL
       DO UPDATE SET revoked_at = NULL, updated_at = now()
       RETURNING id`,
      [
        principalSlug(principal),
        principal.type === "user" ? "AIVO 用户 API" : "AIVO 企业账号 API",
        principal.type,
        principal.id,
      ],
    );
    const clientId = clientResult.rows[0]?.id;
    if (!clientId) throw new Error("api_client_upsert_failed");

    await client.query(
      `UPDATE public_api_keys
          SET revoked_at = now()
        WHERE client_id = $1 AND revoked_at IS NULL`,
      [clientId],
    );
    await client.query(
      `INSERT INTO public_api_keys (
         client_id, key_hash, prefix, last4, scopes, label, created_at
       ) VALUES ($1, $2, $3, $4, $5::text[], $6, $7)`,
      [
        clientId,
        hashPublicApiKey(key),
        prefix,
        last4,
        [...DEFAULT_SCOPES],
        "账户自助生成",
        createdAt,
      ],
    );
    await client.query("COMMIT");
    return { key, prefix, last4, createdAt };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    translateDatabaseError(error);
  } finally {
    client.release();
  }
}
