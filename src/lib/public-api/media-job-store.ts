import type { Pool, PoolClient } from "pg";
import { isDeepStrictEqual } from "node:util";
import { getPool } from "@/lib/pg";
import type {
  PublicMediaJobCommand,
  PublicMediaOperation,
  PublicMediaJobView,
} from "@/lib/public-api/contracts";
import { PublicApiError } from "@/lib/public-api/contracts";

type Queryable = Pool | PoolClient;

export type PublicMediaJobRecord = {
  id: string;
  clientId: string;
  operation: PublicMediaOperation;
  state: PublicMediaJobView["state"];
  request: PublicMediaJobCommand;
  provider: string | null;
  providerConfigId: string | null;
  providerModel: string | null;
  providerRequestId: string | null;
  providerCredentialToken: string | null;
  providerCallbackExpected: boolean;
  result: PublicMediaJobView["result"] | null;
  errorCode: string | null;
  errorMessage: string | null;
  creditUserId: string | null;
  creditAmount: number;
  creditRef: string | null;
  creditState: "none" | "pending" | "charged" | "refunded";
  creditSource: "personal" | "enterprise" | null;
  creditOrganizationId: string | null;
  pollAttempts: number;
  submissionClaimId: string | null;
  submissionClaimedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type DbRow = {
  id: string;
  client_id: string;
  operation: PublicMediaOperation;
  state: PublicMediaJobView["state"];
  request_snapshot: PublicMediaJobCommand;
  provider: string | null;
  provider_config_id: string | null;
  provider_model: string | null;
  provider_request_id: string | null;
  provider_credential_token: string | null;
  provider_callback_expected: boolean;
  result: PublicMediaJobView["result"] | null;
  error_code: string | null;
  error_message: string | null;
  credit_user_id: string | null;
  credit_amount: number | string;
  credit_ref: string | null;
  credit_state: "none" | "pending" | "charged" | "refunded";
  credit_source: "personal" | "enterprise" | null;
  credit_organization_id: string | null;
  poll_attempts: number | string;
  submission_claim_id: string | null;
  submission_claimed_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

function unavailable(): never {
  throw new PublicApiError(
    "AIVO_CONFIGURATION_MISSING",
    503,
    "AIVO public API database is not configured",
  );
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapRow(row: DbRow): PublicMediaJobRecord {
  return {
    id: row.id,
    clientId: row.client_id,
    operation: row.operation,
    state: row.state,
    request: row.request_snapshot,
    provider: row.provider,
    providerConfigId: row.provider_config_id,
    providerModel: row.provider_model,
    providerRequestId: row.provider_request_id,
    providerCredentialToken: row.provider_credential_token,
    providerCallbackExpected: row.provider_callback_expected === true,
    result: row.result,
    errorCode: row.error_code,
    errorMessage: row.error_message,
    creditUserId: row.credit_user_id,
    creditAmount: Number(row.credit_amount ?? 0),
    creditRef: row.credit_ref,
    creditState: row.credit_state,
    creditSource: row.credit_source,
    creditOrganizationId: row.credit_organization_id,
    pollAttempts: Number(row.poll_attempts ?? 0),
    submissionClaimId: row.submission_claim_id,
    submissionClaimedAt: row.submission_claimed_at
      ? toIso(row.submission_claimed_at)
      : null,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

const SELECT_COLUMNS = `
  id, client_id, operation, state, request_snapshot, provider, provider_config_id,
  provider_model, provider_request_id, provider_credential_token,
  provider_callback_expected, result, error_code, error_message,
  credit_user_id, credit_amount, credit_ref, credit_state, credit_source,
  credit_organization_id, poll_attempts, submission_claim_id,
  submission_claimed_at,
  created_at, updated_at`;

function requestSnapshotsEqual(
  left: PublicMediaJobCommand,
  right: PublicMediaJobCommand,
): boolean {
  return isDeepStrictEqual(left, right);
}

export async function createOrGetPublicMediaJob(
  clientId: string,
  command: PublicMediaJobCommand,
  idempotencyKey: string,
): Promise<{ job: PublicMediaJobRecord; created: boolean }> {
  const pool = getPool();
  if (!pool) unavailable();
  const inserted = await pool.query<DbRow>(
    `INSERT INTO public_media_jobs (
       client_id, idempotency_key, operation, request_snapshot
     )
     VALUES ($1, $2, $3, $4::jsonb)
     ON CONFLICT (client_id, idempotency_key) DO NOTHING
     RETURNING ${SELECT_COLUMNS}`,
    [clientId, idempotencyKey, command.operation, JSON.stringify(command)],
  );
  if (inserted.rows[0]) return { job: mapRow(inserted.rows[0]), created: true };

  const existing = await pool.query<DbRow>(
    `SELECT ${SELECT_COLUMNS} FROM public_media_jobs
      WHERE client_id = $1 AND idempotency_key = $2`,
    [clientId, idempotencyKey],
  );
  if (!existing.rows[0]) {
    throw new Error("Public media idempotency lookup did not return a job");
  }
  const existingJob = mapRow(existing.rows[0]);
  if (!requestSnapshotsEqual(existingJob.request, command)) {
    throw new PublicApiError(
      "AIVO_IDEMPOTENCY_CONFLICT",
      409,
      "Idempotency-Key was already used with a different request body",
    );
  }
  return { job: existingJob, created: false };
}

export async function deleteUnbilledPublicMediaJob(
  clientId: string,
  id: string,
): Promise<void> {
  const pool = getPool();
  if (!pool) unavailable();
  await pool.query(
    `DELETE FROM public_media_jobs
      WHERE id = $1
        AND client_id = $2
        AND state = 'queued'
        AND provider_request_id IS NULL
        AND credit_state = 'pending'`,
    [id, clientId],
  );
}

export async function setPublicMediaJobBilling(
  clientId: string,
  id: string,
  billing: {
    userId: string;
    amount: number;
    ref: string;
    source: "personal" | "enterprise";
    organizationId: string | null;
  },
): Promise<PublicMediaJobRecord> {
  const pool = getPool();
  if (!pool) unavailable();
  const { rows } = await pool.query<DbRow>(
    `UPDATE public_media_jobs
        SET credit_user_id = $3, credit_amount = $4, credit_ref = $5,
            credit_source = $6, credit_organization_id = $7,
            credit_state = CASE
              WHEN credit_state = 'none' THEN 'pending'
              ELSE credit_state
            END,
            updated_at = now()
      WHERE id = $1
        AND client_id = $2
        AND state = 'queued'
        AND provider_request_id IS NULL
        AND (
          credit_ref IS NULL
          OR (
            credit_ref = $5
            AND credit_user_id = $3
            AND credit_amount = $4
            AND credit_source = $6
            AND credit_organization_id IS NOT DISTINCT FROM $7
          )
        )
      RETURNING ${SELECT_COLUMNS}`,
    [
      id,
      clientId,
      billing.userId,
      billing.amount,
      billing.ref,
      billing.source,
      billing.organizationId,
    ],
  );
  if (rows[0]) return mapRow(rows[0]);

  const current = await findPublicMediaJob(clientId, id);
  if (
    current &&
    current.creditRef === billing.ref &&
    current.creditUserId === billing.userId &&
    current.creditAmount === billing.amount &&
    current.creditSource === billing.source &&
    current.creditOrganizationId === billing.organizationId
  ) {
    return current;
  }
  throw new Error("Public media job billing could not be attached");
}

export async function setPublicMediaJobCharged(
  clientId: string,
  id: string,
): Promise<PublicMediaJobRecord> {
  const pool = getPool();
  if (!pool) unavailable();
  const { rows } = await pool.query<DbRow>(
    `UPDATE public_media_jobs
        SET credit_state = 'charged', updated_at = now()
      WHERE id = $1
        AND client_id = $2
        AND credit_state IN ('pending', 'charged')
        AND state IN ('queued', 'cancelled')
      RETURNING ${SELECT_COLUMNS}`,
    [id, clientId],
  );
  if (!rows[0]) throw new Error("Public media charge could not be confirmed");
  return mapRow(rows[0]);
}

export async function setPublicMediaJobRefunded(
  clientId: string,
  id: string,
): Promise<void> {
  const pool = getPool();
  if (!pool) unavailable();
  await pool.query(
    `UPDATE public_media_jobs
        SET credit_state = 'refunded', updated_at = now()
      WHERE id = $1
        AND client_id = $2
        AND credit_state = 'charged'
        AND state IN ('failed', 'cancelled')`,
    [id, clientId],
  );
}

export async function claimPublicMediaJobSubmission(
  clientId: string,
  id: string,
  claimId: string,
): Promise<boolean> {
  const pool = getPool();
  if (!pool) unavailable();
  const { rowCount } = await pool.query(
    `UPDATE public_media_jobs
        SET submission_claim_id = $3, submission_claimed_at = now(), updated_at = now()
      WHERE id = $1
        AND client_id = $2
        AND state = 'queued'
        AND provider_request_id IS NULL
        AND (
          submission_claim_id IS NULL
          OR submission_claimed_at < now() - interval '5 minutes'
        )`,
    [id, clientId, claimId],
  );
  return rowCount === 1;
}

export async function findPublicMediaJob(
  clientId: string,
  id: string,
): Promise<PublicMediaJobRecord | null> {
  const pool = getPool();
  if (!pool) unavailable();
  const { rows } = await pool.query<DbRow>(
    `SELECT ${SELECT_COLUMNS} FROM public_media_jobs WHERE id = $1 AND client_id = $2`,
    [id, clientId],
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function findPendingPublicMediaJobs(
  staleSeconds = 20,
  limit = 25,
): Promise<PublicMediaJobRecord[]> {
  const pool = getPool();
  if (!pool) return [];
  const { rows } = await pool.query<DbRow>(
    `SELECT ${SELECT_COLUMNS}
       FROM public_media_jobs
      WHERE updated_at < now() - ($1 * interval '1 second')
        AND (
          (
            state IN ('queued', 'running')
            AND provider_request_id IS NOT NULL
            AND provider_model IS NOT NULL
          )
          OR (
            state = 'queued'
            AND provider_request_id IS NULL
            AND credit_state IN ('pending', 'charged')
            AND (
              submission_claimed_at IS NULL
              OR submission_claimed_at < now() - interval '5 minutes'
            )
          )
          OR (
            state = 'running'
            AND provider_request_id IS NULL
            AND (
              (
                provider_callback_expected = false
                AND submission_claimed_at < now() - interval '5 minutes'
              )
              OR (
                provider_callback_expected = true
                AND submission_claimed_at < now() - interval '30 minutes'
              )
            )
          )
          OR (
            (
              state = 'failed'
              OR (
                state = 'cancelled'
                AND provider_request_id IS NULL
              )
            )
            AND credit_state = 'charged'
          )
        )
      ORDER BY updated_at ASC
      LIMIT $2`,
    [Math.max(1, staleSeconds), Math.max(1, limit)],
  );
  return rows.map(mapRow);
}

async function lockPublicMediaJob(
  client: PoolClient,
  clientId: string,
  id: string,
): Promise<PublicMediaJobRecord | null> {
  const { rows } = await client.query<DbRow>(
    `SELECT ${SELECT_COLUMNS} FROM public_media_jobs
      WHERE id = $1 AND client_id = $2
      FOR UPDATE`,
    [id, clientId],
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function withLockedPublicMediaJob<T>(
  clientId: string,
  id: string,
  operation: (client: PoolClient, job: PublicMediaJobRecord) => Promise<T>,
): Promise<T | null> {
  const pool = getPool();
  if (!pool) unavailable();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const job = await lockPublicMediaJob(client, clientId, id);
    if (!job) {
      await client.query("COMMIT");
      return null;
    }
    const result = await operation(client, job);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function setPublicMediaJobProvider(
  client: Queryable,
  id: string,
  claimId: string,
  requestId: string,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE public_media_jobs
        SET provider_request_id = $3,
            submission_claim_id = NULL, submission_claimed_at = NULL,
            updated_at = now()
      WHERE id = $1
        AND submission_claim_id = $2
        AND state = 'running'
        AND provider_request_id IS NULL`,
    [id, claimId, requestId],
  );
  return rowCount === 1;
}

export async function setPublicMediaJobSubmitting(
  client: Queryable,
  id: string,
  claimId: string,
  provider: string,
  providerConfigId: string,
  model: string,
  providerCredentialToken: string,
  providerCallbackExpected: boolean,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE public_media_jobs
        SET provider = $3, provider_config_id = $4, provider_model = $5,
            provider_credential_token = $6, provider_callback_expected = $7,
            state = 'running',
            started_at = COALESCE(started_at, now()), updated_at = now()
      WHERE id = $1
        AND submission_claim_id = $2
        AND state = 'queued'
        AND provider_request_id IS NULL`,
    [
      id,
      claimId,
      provider,
      providerConfigId,
      model,
      providerCredentialToken,
      providerCallbackExpected,
    ],
  );
  return rowCount === 1;
}

export async function bindPublicMediaJobProviderRequest(
  clientId: string,
  id: string,
  claimId: string,
  requestId: string,
): Promise<boolean> {
  return (
    (await withLockedPublicMediaJob(clientId, id, (db) =>
      setPublicMediaJobProvider(db, id, claimId, requestId),
    )) === true
  );
}

export async function touchPublicMediaJobPoll(
  clientId: string,
  id: string,
): Promise<void> {
  const pool = getPool();
  if (!pool) unavailable();
  await pool.query(
    `UPDATE public_media_jobs
        SET poll_attempts = poll_attempts + 1, updated_at = now()
      WHERE id = $1
        AND client_id = $2
        AND state IN ('queued', 'running')`,
    [id, clientId],
  );
}

export async function setPublicMediaJobSucceeded(
  client: Queryable,
  id: string,
  result: NonNullable<PublicMediaJobView["result"]>,
): Promise<void> {
  await client.query(
    `UPDATE public_media_jobs
        SET state = 'succeeded', result = $2::jsonb, error_code = NULL, error_message = NULL,
            completed_at = now(), updated_at = now()
      WHERE id = $1 AND state IN ('queued', 'running')`,
    [id, JSON.stringify(result)],
  );
}

export async function setPublicMediaJobFailed(
  client: Queryable,
  id: string,
  code: string,
  message: string,
): Promise<void> {
  await client.query(
    `UPDATE public_media_jobs
        SET state = 'failed', error_code = $2, error_message = $3,
            submission_claim_id = NULL, submission_claimed_at = NULL,
            completed_at = now(), updated_at = now()
      WHERE id = $1 AND state IN ('queued', 'running')`,
    [id, code, message.slice(0, 1000)],
  );
}

export async function setPublicMediaJobCancelled(
  client: Queryable,
  id: string,
): Promise<void> {
  await client.query(
    `UPDATE public_media_jobs
        SET state = 'cancelled',
            submission_claim_id = NULL, submission_claimed_at = NULL,
            cancelled_at = now(), completed_at = now(), updated_at = now()
      WHERE id = $1 AND state IN ('queued', 'running')`,
    [id],
  );
}
