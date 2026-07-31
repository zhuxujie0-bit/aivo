import type { PoolClient } from "pg";
import {
  type ClipUploadPart,
  type ClipUploadRecord,
  type ClipUploadState,
} from "@/lib/clip-large-upload-contract";
import { getPool } from "@/lib/pg";

const UPLOAD_COLUMNS = `
  id, user_id, state, object_key, multipart_upload_id, original_name,
  content_type, expected_bytes, received_bytes, fingerprint, source_url,
  completed_parts, progress, phase, message, error, created_at, updated_at, expires_at
`;

type UploadRow = Record<string, unknown>;
export interface ClipUploadQueryClient {
  query(
    sql: string,
    values?: unknown[],
  ): Promise<{ rows: unknown[] }>;
}
export type ClipCompletionClaimStatus =
  | "claimed"
  | "reconcile"
  | "ready"
  | "expired"
  | "conflict"
  | "missing";
export type ClipCancellationClaimStatus =
  | "cancelled"
  | "already-cancelled"
  | "expired"
  | "conflict"
  | "missing";

export interface ClipUploadClaimResult<TStatus extends string> {
  status: TStatus;
  upload: ClipUploadRecord | null;
}

function asIsoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? "");
}

function normalizeParts(value: unknown): ClipUploadPart[] {
  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      parsed = [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((part) => {
    if (!part || typeof part !== "object") return [];
    const partNumber = Number((part as Record<string, unknown>).partNumber);
    const etag = String((part as Record<string, unknown>).etag ?? "");
    return Number.isSafeInteger(partNumber) && partNumber > 0 && etag
      ? [{ partNumber, etag }]
      : [];
  });
}

function normalizeUpload(row: UploadRow | null | undefined): ClipUploadRecord | null {
  if (!row) return null;
  return {
    id: String(row.id),
    userId: String(row.user_id),
    state: String(row.state) as ClipUploadState,
    objectKey: String(row.object_key),
    multipartUploadId: row.multipart_upload_id ? String(row.multipart_upload_id) : null,
    originalName: String(row.original_name),
    contentType: String(row.content_type),
    expectedBytes: Number(row.expected_bytes),
    receivedBytes: Number(row.received_bytes),
    fingerprint: row.fingerprint ? String(row.fingerprint) : null,
    sourceUrl: row.source_url ? String(row.source_url) : null,
    completedParts: normalizeParts(row.completed_parts),
    progress: Number(row.progress),
    phase: String(row.phase),
    message: String(row.message),
    error: row.error ? String(row.error) : null,
    createdAt: asIsoString(row.created_at),
    updatedAt: asIsoString(row.updated_at),
    expiresAt: asIsoString(row.expires_at),
  };
}

async function selectResumableForUpdate(
  client: PoolClient,
  userId: string,
  fingerprint: string,
): Promise<ClipUploadRecord | null> {
  const { rows } = await client.query(
    `SELECT ${UPLOAD_COLUMNS}
       FROM clip_uploads
      WHERE user_id = $1
        AND fingerprint = $2
        AND state IN ('uploading', 'importing')
        AND expires_at > now()
      ORDER BY created_at DESC
      LIMIT 1
      FOR UPDATE`,
    [userId, fingerprint],
  );
  return normalizeUpload(rows[0] as UploadRow | undefined);
}

async function expireClipUploadForUser(
  client: ClipUploadQueryClient,
  id: string,
  userId: string,
): Promise<void> {
  await client.query(
    `UPDATE clip_uploads
        SET state = 'expired',
            phase = 'expired',
            message = '上传会话已过期',
            error = 'upload_session_expired',
            lease_id = NULL,
            lease_expires_at = NULL,
            updated_at = now()
      WHERE id = $1
        AND user_id = $2
        AND state IN ('uploading', 'importing', 'completing')
        AND expires_at <= now()`,
    [id, userId],
  );
}

async function selectUploadForUser(
  client: ClipUploadQueryClient,
  id: string,
  userId: string,
  forUpdate = false,
): Promise<ClipUploadRecord | null> {
  const { rows } = await client.query(
    `SELECT ${UPLOAD_COLUMNS}
       FROM clip_uploads
      WHERE id = $1 AND user_id = $2
      ${forUpdate ? "FOR UPDATE" : ""}`,
    [id, userId],
  );
  return normalizeUpload(rows[0] as UploadRow | undefined);
}

export async function findResumableClipUpload(
  userId: string,
  fingerprint: string,
): Promise<ClipUploadRecord | null> {
  const pool = getPool();
  if (!pool) return null;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const upload = await selectResumableForUpdate(client, userId, fingerprint);
    await client.query("COMMIT");
    return upload;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function createClipUpload(input: {
  id?: string;
  userId: string;
  originalName: string;
  contentType: string;
  expectedBytes: number;
  fingerprint?: string;
  objectKey: string;
  multipartUploadId?: string;
  sourceUrl?: string;
  state: "uploading" | "importing";
}): Promise<ClipUploadRecord> {
  const pool = getPool();
  if (!pool) throw new Error("clip_upload_database_unavailable");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (input.fingerprint) {
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `${input.userId}:${input.fingerprint}`,
      ]);
      const existing = await selectResumableForUpdate(
        client,
        input.userId,
        input.fingerprint,
      );
      if (existing) {
        await client.query("COMMIT");
        return existing;
      }
    }

    const { rows } = await client.query(
      `INSERT INTO clip_uploads (
         id, user_id, state, object_key, multipart_upload_id, original_name,
         content_type, expected_bytes, fingerprint, source_url, phase, message
       ) VALUES (
         COALESCE($1::uuid, gen_random_uuid()), $2, $3, $4, $5, $6,
         $7, $8, $9, $10, $3, $11
       )
       RETURNING ${UPLOAD_COLUMNS}`,
      [
        input.id ?? null,
        input.userId,
        input.state,
        input.objectKey,
        input.multipartUploadId ?? null,
        input.originalName,
        input.contentType,
        input.expectedBytes,
        input.fingerprint ?? null,
        input.sourceUrl ?? null,
        input.state === "uploading" ? "等待上传" : "等待导入",
      ],
    );
    await client.query("COMMIT");
    const upload = normalizeUpload(rows[0] as UploadRow | undefined);
    if (!upload) throw new Error("clip_upload_insert_failed");
    return upload;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function getClipUploadForUser(
  id: string,
  userId: string,
): Promise<ClipUploadRecord | null> {
  const pool = getPool();
  if (!pool) return null;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await expireClipUploadForUser(client, id, userId);
    const upload = await selectUploadForUser(client, id, userId);
    await client.query("COMMIT");
    return upload;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function attachMultipartUploadIdForUser(
  id: string,
  userId: string,
  multipartUploadId: string,
): Promise<ClipUploadRecord | null> {
  const pool = getPool();
  if (!pool) return null;
  const { rows } = await pool.query(
    `UPDATE clip_uploads
        SET multipart_upload_id = $3,
            updated_at = now(),
            message = '上传会话已就绪'
      WHERE id = $1
        AND user_id = $2
        AND state = 'uploading'
        AND expires_at > now()
        AND multipart_upload_id IS NULL
      RETURNING ${UPLOAD_COLUMNS}`,
    [id, userId, multipartUploadId],
  );
  return normalizeUpload(rows[0] as UploadRow | undefined);
}

export async function claimClipUploadCompletionForUser(
  id: string,
  userId: string,
  claimId: string,
  parts: ClipUploadPart[],
): Promise<ClipUploadClaimResult<ClipCompletionClaimStatus>> {
  const pool = getPool();
  if (!pool) {
    return { status: "missing", upload: null };
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await claimClipUploadCompletionInTransaction(
      client,
      id,
      userId,
      claimId,
      parts,
    );
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function claimClipUploadCompletionInTransaction(
  client: ClipUploadQueryClient,
  id: string,
  userId: string,
  claimId: string,
  parts: ClipUploadPart[],
): Promise<ClipUploadClaimResult<ClipCompletionClaimStatus>> {
  await expireClipUploadForUser(client, id, userId);
  const { rows } = await client.query(
      `UPDATE clip_uploads
          SET state = 'completing',
              phase = 'completing',
              message = '正在校验并完成上传',
              completed_parts = CASE
                WHEN state = 'uploading' THEN $4::jsonb
                ELSE completed_parts
              END,
              lease_id = $3::uuid,
              lease_expires_at = now() + interval '5 minutes',
              updated_at = now()
        WHERE id = $1
          AND user_id = $2
          AND multipart_upload_id IS NOT NULL
          AND (
            (state = 'uploading' AND expires_at > now())
            OR
            (
              state = 'completing'
              AND (lease_expires_at IS NULL OR lease_expires_at <= now())
              AND expires_at > now()
              AND completed_parts = $4::jsonb
            )
          )
        RETURNING ${UPLOAD_COLUMNS}`,
      [id, userId, claimId, JSON.stringify(parts)],
  );
  const claimed = normalizeUpload(rows[0] as UploadRow | undefined);
  if (claimed) {
    return { status: "claimed", upload: claimed };
  }

  const upload = await selectUploadForUser(client, id, userId, true);
  if (!upload) return { status: "missing", upload: null };
  if (upload.state === "completing") {
    return { status: "reconcile", upload };
  }
  if (upload.state === "ready") return { status: "ready", upload };
  if (upload.state === "expired") return { status: "expired", upload };
  return { status: "conflict", upload };
}

export async function releaseClipUploadCompletionForUser(
  id: string,
  userId: string,
  claimId: string,
): Promise<ClipUploadRecord | null> {
  const pool = getPool();
  if (!pool) return null;
  const { rows } = await pool.query(
    `UPDATE clip_uploads
        SET state = CASE WHEN expires_at <= now() THEN 'expired' ELSE 'uploading' END,
            phase = CASE WHEN expires_at <= now() THEN 'expired' ELSE 'uploading' END,
            message = CASE
              WHEN expires_at <= now() THEN '上传会话已过期'
              ELSE '上传校验未完成，请重试'
            END,
            error = CASE
              WHEN expires_at <= now() THEN 'upload_session_expired'
              ELSE NULL
            END,
            lease_id = NULL,
            lease_expires_at = NULL,
            updated_at = now()
      WHERE id = $1
        AND user_id = $2
        AND state IN ('completing', 'expired')
        AND lease_id = $3::uuid
      RETURNING ${UPLOAD_COLUMNS}`,
    [id, userId, claimId],
  );
  return normalizeUpload(rows[0] as UploadRow | undefined);
}

export async function completeClipUploadForUser(
  id: string,
  userId: string,
  receivedBytes: number,
): Promise<ClipUploadRecord | null> {
  const pool = getPool();
  if (!pool) return null;
  const { rows } = await pool.query(
    `UPDATE clip_uploads
        SET state = 'ready',
            received_bytes = $3,
            progress = 100,
            phase = 'ready',
            message = '上传完成',
            error = NULL,
            multipart_upload_id = NULL,
            lease_id = NULL,
            lease_expires_at = NULL,
            updated_at = now()
      WHERE id = $1
        AND user_id = $2
        AND state = 'completing'
      RETURNING ${UPLOAD_COLUMNS}`,
    [id, userId, receivedBytes],
  );
  return normalizeUpload(rows[0] as UploadRow | undefined);
}

export async function claimClipUploadCancellationForUser(
  id: string,
  userId: string,
): Promise<ClipUploadClaimResult<ClipCancellationClaimStatus>> {
  const pool = getPool();
  if (!pool) return { status: "missing", upload: null };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await expireClipUploadForUser(client, id, userId);
    const { rows } = await client.query(
      `UPDATE clip_uploads
          SET state = 'cancelled',
              phase = 'cancelled',
              message = '上传已取消',
              error = NULL,
              updated_at = now()
        WHERE id = $1
          AND user_id = $2
          AND state IN ('uploading', 'importing')
          AND expires_at > now()
        RETURNING ${UPLOAD_COLUMNS}`,
      [id, userId],
    );
    const cancelled = normalizeUpload(rows[0] as UploadRow | undefined);
    if (cancelled) {
      await client.query("COMMIT");
      return { status: "cancelled", upload: cancelled };
    }

    const upload = await selectUploadForUser(client, id, userId, true);
    await client.query("COMMIT");
    if (!upload) return { status: "missing", upload: null };
    if (upload.state === "cancelled") {
      return { status: "already-cancelled", upload };
    }
    if (upload.state === "expired") return { status: "expired", upload };
    return { status: "conflict", upload };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function clearClipUploadMultipartForUser(
  id: string,
  userId: string,
): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await pool.query(
    `UPDATE clip_uploads
        SET multipart_upload_id = NULL,
            updated_at = now()
      WHERE id = $1
        AND user_id = $2
        AND state IN ('cancelled', 'failed', 'expired')`,
    [id, userId],
  );
}

export async function failClipUploadForUser(
  id: string,
  userId: string,
  message: string,
): Promise<ClipUploadRecord | null> {
  const pool = getPool();
  if (!pool) return null;
  const { rows } = await pool.query(
    `UPDATE clip_uploads
        SET state = 'failed',
            phase = 'failed',
            message = '上传失败',
            error = $3,
            multipart_upload_id = NULL,
            updated_at = now()
      WHERE id = $1
        AND user_id = $2
        AND state IN ('uploading', 'importing', 'completing')
      RETURNING ${UPLOAD_COLUMNS}`,
    [id, userId, message.slice(0, 500)],
  );
  return normalizeUpload(rows[0] as UploadRow | undefined);
}
