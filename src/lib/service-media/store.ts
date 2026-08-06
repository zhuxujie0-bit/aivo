import crypto from "crypto";
import type { Pool, PoolClient } from "pg";
import { getPool } from "@/lib/pg";
import {
  type CreateServiceMediaJob,
  type ServiceMediaErrorCode,
  type ServiceMediaOperation,
  type ServiceMediaResult,
  type ServiceMediaState,
  ServiceMediaError,
} from "@/lib/service-media/contracts";
import {
  type AccountMediaPrincipal,
  type ServiceMediaPrincipal,
} from "@/lib/service-media/auth";
import { serviceMediaOperationCost } from "@/lib/service-media/costs";

type Queryable = Pool | PoolClient;
type ServiceMediaOwnerPrincipal = AccountMediaPrincipal | ServiceMediaPrincipal;
export type ServiceMediaEventType = "queued" | "started" | "succeeded" | "failed" | "cancelled" | "heartbeat";
export type ServiceMediaCreditState = "unbilled" | "pending" | "charged" | "refunding" | "refunded";
export type ServiceMediaCreditSource = "enterprise" | "personal";

export type ServiceMediaJob = {
  id: string;
  serviceAccountId: string;
  apiClientId: string | null;
  workspaceId: string;
  operation: ServiceMediaOperation;
  state: ServiceMediaState;
  request: CreateServiceMediaJob;
  result: ServiceMediaResult | null;
  errorCode: ServiceMediaErrorCode | null;
  errorMessage: string | null;
  creditUserId: string | null;
  creditAmount: number;
  creditRef: string | null;
  creditSource: ServiceMediaCreditSource | null;
  creditOrganizationId: string | null;
  creditState: ServiceMediaCreditState;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
};

export type RefundableServiceMediaJob = ServiceMediaJob & {
  creditUserId: string;
  creditRef: string;
  creditSource: ServiceMediaCreditSource;
  creditState: "refunding";
};

export type ServiceMediaCharge = {
  userId: string;
  amount: number;
  ref: string;
  source: ServiceMediaCreditSource;
  organizationId: string | null;
};

export type ServiceMediaEvent = {
  id: string;
  jobId: string;
  state: ServiceMediaState;
  type: ServiceMediaEventType;
  data: Record<string, unknown>;
  createdAt: string;
};

type JobRow = {
  id: string;
  service_account_id: string;
  api_client_id: string | null;
  workspace_id: string;
  operation: ServiceMediaOperation;
  state: ServiceMediaState;
  request_snapshot: CreateServiceMediaJob | string;
  result: ServiceMediaResult | string | null;
  error_code: ServiceMediaErrorCode | null;
  error_message: string | null;
  credit_user_id: string | null;
  credit_amount: number | string;
  credit_ref: string | null;
  credit_source: ServiceMediaCreditSource | null;
  credit_organization_id: string | null;
  credit_state: ServiceMediaCreditState;
  created_at: Date | string;
  updated_at: Date | string;
  started_at: Date | string | null;
  completed_at: Date | string | null;
  cancelled_at: Date | string | null;
};

type EventRow = {
  id: string | number;
  job_id: string;
  state: ServiceMediaState;
  type: ServiceMediaEventType;
  data: Record<string, unknown> | string;
  created_at: Date | string;
};

const JOB_COLUMNS = `
  id, service_account_id, api_client_id, workspace_id, operation, state,
  request_snapshot, result, error_code, error_message, credit_user_id,
  credit_amount, credit_ref, credit_source, credit_organization_id,
  credit_state, created_at, updated_at, started_at, completed_at,
  cancelled_at`;

let localSettlementQueue: Promise<void> = Promise.resolve();

async function withLocalSettlementSlot<T>(action: () => Promise<T>): Promise<T> {
  const previous = localSettlementQueue;
  let release!: () => void;
  localSettlementQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await action();
  } finally {
    release();
  }
}

function storageUnavailable(): never {
  throw new ServiceMediaError("PROVIDER_REQUEST_FAILED", 502, "Service task storage is unavailable");
}

function isAccountMediaPrincipal(principal: ServiceMediaOwnerPrincipal): principal is AccountMediaPrincipal {
  return "clientId" in principal;
}

function ownerScope(principal: ServiceMediaOwnerPrincipal): {
  apiClientId: string | null;
  serviceAccountId: string;
  workspaceId: string;
} {
  if (isAccountMediaPrincipal(principal)) {
    return {
      apiClientId: principal.clientId,
      serviceAccountId: `account:${principal.clientId}`,
      workspaceId: principal.workspaceId,
    };
  }

  return {
    apiClientId: null,
    serviceAccountId: principal.serviceAccountId,
    workspaceId: principal.workspaceId,
  };
}

function accountBillingDefaults(principal: AccountMediaPrincipal, command: CreateServiceMediaJob): {
  creditUserId: string;
  creditAmount: number;
} {
  return {
    creditUserId: principal.userId,
    creditAmount: serviceMediaOperationCost(command.operation),
  };
}

function toIso(value: Date | string | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function json<T>(value: T | string | null): T | null {
  if (value === null) return null;
  return typeof value === "string" ? JSON.parse(value) as T : value as T;
}

function mapJob(row: JobRow): ServiceMediaJob {
  return {
    id: row.id,
    serviceAccountId: row.service_account_id,
    apiClientId: row.api_client_id,
    workspaceId: row.workspace_id,
    operation: row.operation,
    state: row.state,
    request: json<CreateServiceMediaJob>(row.request_snapshot)!,
    result: json<ServiceMediaResult>(row.result),
    errorCode: row.error_code,
    errorMessage: row.error_message,
    creditUserId: row.credit_user_id,
    creditAmount: Number(row.credit_amount ?? 0),
    creditRef: row.credit_ref,
    creditSource: row.credit_source,
    creditOrganizationId: row.credit_organization_id,
    creditState: row.credit_state,
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
    startedAt: toIso(row.started_at),
    completedAt: toIso(row.completed_at),
    cancelledAt: toIso(row.cancelled_at),
  };
}

function mapEvent(row: EventRow): ServiceMediaEvent {
  return {
    id: String(row.id),
    jobId: row.job_id,
    state: row.state,
    type: row.type,
    data: json<Record<string, unknown>>(row.data) ?? {},
    createdAt: toIso(row.created_at)!,
  };
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, canonicalize(item)]),
    );
  }
  return value;
}

function fingerprint(command: CreateServiceMediaJob): string {
  return crypto.createHash("sha256").update(JSON.stringify(canonicalize(command))).digest("hex");
}

function jobId(): string {
  return `smj_${crypto.randomUUID().replaceAll("-", "")}`;
}

async function transaction<T>(action: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = getPool();
  if (!pool) storageUnavailable();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await action(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function appendServiceMediaEvent(
  db: Queryable,
  jobId: string,
  state: ServiceMediaState,
  type: ServiceMediaEventType,
  data: Record<string, unknown> = {},
): Promise<ServiceMediaEvent> {
  const { rows } = await db.query<EventRow>(
    `INSERT INTO service_media_events (job_id, state, type, data)
     VALUES ($1, $2, $3, $4::jsonb)
     RETURNING id, job_id, state, type, data, created_at`,
    [jobId, state, type, JSON.stringify(data)],
  );
  return mapEvent(rows[0]!);
}

/** Audit only. AIVOYA owns customer quota; no public Job view includes billing fields. */
export async function recordServiceMediaLedger(
  db: Queryable,
  job: Pick<ServiceMediaJob, "id" | "serviceAccountId" | "apiClientId" | "workspaceId" | "operation">,
  entryType: "queued" | "started" | "succeeded" | "failed" | "cancelled",
  costMetadata: Record<string, unknown> = {},
): Promise<void> {
  await db.query(
    `INSERT INTO service_media_ledger
      (job_id, service_account_id, api_client_id, workspace_id, operation, entry_type, cost_metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      job.id,
      job.serviceAccountId,
      job.apiClientId,
      job.workspaceId,
      job.operation,
      entryType,
      JSON.stringify(costMetadata),
    ],
  );
}

export async function createOrReplayServiceMediaJob(
  principal: ServiceMediaOwnerPrincipal,
  command: CreateServiceMediaJob,
  idempotencyKey: string,
): Promise<{ job: ServiceMediaJob; replayed: boolean }> {
  const requestFingerprint = fingerprint(command);
  const owner = ownerScope(principal);

  return transaction(async (client) => {
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext($1))",
      [`${owner.apiClientId ?? owner.serviceAccountId}:${owner.workspaceId}:${idempotencyKey}`],
    );

    if (isAccountMediaPrincipal(principal)) {
      const billing = accountBillingDefaults(principal, command);
      const existing = await client.query<{ request_fingerprint: string; job_id: string }>(
        `SELECT request_fingerprint, job_id
           FROM service_media_idempotency
          WHERE api_client_id = $1 AND workspace_id = $2 AND idempotency_key = $3
          FOR UPDATE`,
        [principal.clientId, principal.workspaceId, idempotencyKey],
      );
      if (existing.rows[0]) {
        if (existing.rows[0].request_fingerprint !== requestFingerprint) {
          throw new ServiceMediaError("IDEMPOTENCY_CONFLICT", 409, "Idempotency-Key was already used with a different request");
        }
        const replay = await client.query<JobRow>(
          `SELECT ${JOB_COLUMNS} FROM service_media_jobs WHERE id = $1 FOR UPDATE`,
          [existing.rows[0].job_id],
        );
        if (!replay.rows[0]) storageUnavailable();
        return { job: mapJob(replay.rows[0]!), replayed: true };
      }

      const id = jobId();
      const inserted = await client.query<JobRow>(
        `INSERT INTO service_media_jobs
         (id, service_account_id, api_client_id, workspace_id, operation, request_snapshot,
          credit_user_id, credit_amount, credit_state)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, 'unbilled')
         RETURNING ${JOB_COLUMNS}`,
        [
          id,
          owner.serviceAccountId,
          principal.clientId,
          principal.workspaceId,
          command.operation,
          JSON.stringify(command),
          billing.creditUserId,
          billing.creditAmount,
        ],
      );
      const job = mapJob(inserted.rows[0]!);
      await client.query(
        `INSERT INTO service_media_idempotency
         (service_account_id, api_client_id, workspace_id, idempotency_key, request_fingerprint, job_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (service_account_id, workspace_id, idempotency_key) DO NOTHING`,
        [owner.serviceAccountId, principal.clientId, principal.workspaceId, idempotencyKey, requestFingerprint, id],
      );
      await appendServiceMediaEvent(client, id, "queued", "queued", { operation: job.operation });
      await recordServiceMediaLedger(client, job, "queued");
      return { job, replayed: false };
    }

    const existing = await client.query<{ request_fingerprint: string; job_id: string }>(
      `SELECT request_fingerprint, job_id
         FROM service_media_idempotency
        WHERE service_account_id = $1 AND workspace_id = $2 AND idempotency_key = $3
        FOR UPDATE`,
      [principal.serviceAccountId, principal.workspaceId, idempotencyKey],
    );
    if (existing.rows[0]) {
      if (existing.rows[0].request_fingerprint !== requestFingerprint) {
        throw new ServiceMediaError("IDEMPOTENCY_CONFLICT", 409, "Idempotency-Key was already used with a different request");
      }
      const replay = await client.query<JobRow>(
        `SELECT ${JOB_COLUMNS} FROM service_media_jobs WHERE id = $1 FOR UPDATE`,
        [existing.rows[0].job_id],
      );
      if (!replay.rows[0]) storageUnavailable();
      return { job: mapJob(replay.rows[0]!), replayed: true };
    }

    const id = jobId();
    const inserted = await client.query<JobRow>(
      `INSERT INTO service_media_jobs
       (id, service_account_id, api_client_id, workspace_id, operation, request_snapshot,
        credit_amount, credit_state)
       VALUES ($1, $2, NULL, $3, $4, $5::jsonb, 0, 'unbilled')
       RETURNING ${JOB_COLUMNS}`,
      [id, principal.serviceAccountId, principal.workspaceId, command.operation, JSON.stringify(command)],
    );
    const job = mapJob(inserted.rows[0]!);
    await client.query(
      `INSERT INTO service_media_idempotency
       (service_account_id, api_client_id, workspace_id, idempotency_key, request_fingerprint, job_id)
       VALUES ($1, NULL, $2, $3, $4, $5)
       ON CONFLICT (service_account_id, workspace_id, idempotency_key) DO NOTHING`,
      [principal.serviceAccountId, principal.workspaceId, idempotencyKey, requestFingerprint, id],
    );
    await appendServiceMediaEvent(client, id, "queued", "queued", { operation: job.operation });
    await recordServiceMediaLedger(client, job, "queued");
    return { job, replayed: false };
  });
}

export async function findServiceMediaJob(
  principal: ServiceMediaOwnerPrincipal,
  id: string,
): Promise<ServiceMediaJob | null> {
  const pool = getPool();
  if (!pool) storageUnavailable();

  if (isAccountMediaPrincipal(principal)) {
    const { rows } = await pool.query<JobRow>(
      `SELECT ${JOB_COLUMNS}
         FROM service_media_jobs
        WHERE api_client_id = $1 AND workspace_id = $2 AND id = $3`,
      [principal.clientId, principal.workspaceId, id],
    );
    return rows[0] ? mapJob(rows[0]) : null;
  }

  const { rows } = await pool.query<JobRow>(
    `SELECT ${JOB_COLUMNS}
       FROM service_media_jobs
      WHERE id = $1 AND service_account_id = $2 AND workspace_id = $3`,
    [id, principal.serviceAccountId, principal.workspaceId],
  );
  return rows[0] ? mapJob(rows[0]) : null;
}

export async function findServiceMediaJobForRunner(id: string): Promise<ServiceMediaJob | null> {
  const pool = getPool();
  if (!pool) storageUnavailable();
  const { rows } = await pool.query<JobRow>(`SELECT ${JOB_COLUMNS} FROM service_media_jobs WHERE id = $1`, [id]);
  return rows[0] ? mapJob(rows[0]) : null;
}

export async function withServiceMediaJobSettlementLock<T>(
  id: string,
  action: () => Promise<T>,
): Promise<T> {
  return withLocalSettlementSlot(async () => {
    const pool = getPool();
    if (!pool) storageUnavailable();
    const client = await pool.connect();
    const lockNamespace = "service-media-settlement";
    try {
      await client.query(
        "SELECT pg_advisory_lock(hashtext($1), hashtext($2))",
        [lockNamespace, id],
      );
      return await action();
    } finally {
      await client.query(
        "SELECT pg_advisory_unlock(hashtext($1), hashtext($2))",
        [lockNamespace, id],
      ).catch(() => undefined);
      client.release();
    }
  });
}

export async function claimServiceMediaJob(id: string): Promise<ServiceMediaJob | null> {
  return transaction(async (client) => {
    const locked = await client.query<JobRow>(
      `SELECT ${JOB_COLUMNS} FROM service_media_jobs WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (!locked.rows[0]) return null;
    const current = mapJob(locked.rows[0]);
    if (current.state !== "queued") return null;
    if (current.creditUserId && current.creditState !== "charged") return current;
    const updated = await client.query<JobRow>(
      `UPDATE service_media_jobs
          SET state = 'running', started_at = now(), updated_at = now()
        WHERE id = $1
          AND state = 'queued'
          AND (
            credit_user_id IS NULL
            OR credit_state = 'charged'
          )
        RETURNING ${JOB_COLUMNS}`,
      [id],
    );
    if (!updated.rows[0]) return current;
    const job = mapJob(updated.rows[0]!);
    await appendServiceMediaEvent(client, id, "running", "started", { operation: job.operation });
    await recordServiceMediaLedger(client, job, "started");
    return job;
  });
}

export async function prepareServiceMediaJobCharge(
  id: string,
  charge: ServiceMediaCharge,
): Promise<ServiceMediaJob | null> {
  return transaction(async (client) => {
    const locked = await client.query<JobRow>(
      `SELECT ${JOB_COLUMNS} FROM service_media_jobs WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (!locked.rows[0]) return null;

    const current = mapJob(locked.rows[0]);
    if (current.state !== "queued") return null;
    if (current.creditAmount !== charge.amount) return null;
    if (current.creditUserId && current.creditUserId !== charge.userId) return null;
    if (
      current.creditState === "pending"
      && current.creditRef === charge.ref
      && current.creditSource === charge.source
      && current.creditOrganizationId === charge.organizationId
    ) {
      return current;
    }
    if (current.creditState !== "unbilled") return null;

    const updated = await client.query<JobRow>(
      `UPDATE service_media_jobs
          SET credit_user_id = $2,
              credit_amount = $3,
              credit_ref = $4,
              credit_source = $5,
              credit_organization_id = $6,
              credit_state = 'pending',
              updated_at = now()
        WHERE id = $1
          AND state = 'queued'
        RETURNING ${JOB_COLUMNS}`,
      [id, charge.userId, charge.amount, charge.ref, charge.source, charge.organizationId],
    );
    return updated.rows[0] ? mapJob(updated.rows[0]) : null;
  });
}

export async function markServiceMediaJobCharged(id: string): Promise<ServiceMediaJob | null> {
  return transaction(async (client) => {
    const locked = await client.query<JobRow>(
      `SELECT ${JOB_COLUMNS} FROM service_media_jobs WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (!locked.rows[0]) return null;

    const current = mapJob(locked.rows[0]);
    if (current.creditState === "charged") return current;
    if (current.creditState !== "pending") return null;

    const updated = await client.query<JobRow>(
      `UPDATE service_media_jobs
          SET credit_state = 'charged', updated_at = now()
        WHERE id = $1
          AND credit_state = 'pending'
        RETURNING ${JOB_COLUMNS}`,
      [id],
    );
    return updated.rows[0] ? mapJob(updated.rows[0]) : null;
  });
}

export async function confirmOrDeletePendingServiceMediaJob(
  id: string,
): Promise<ServiceMediaJob | null> {
  return transaction(async (client) => {
    const locked = await client.query<JobRow>(
      `SELECT ${JOB_COLUMNS} FROM service_media_jobs WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (!locked.rows[0]) return null;

    const current = mapJob(locked.rows[0]);
    if (current.state !== "queued") return current;
    if (current.creditState === "charged") return current;
    if (current.creditState !== "pending") return current;
    if (
      !current.creditUserId
      || !current.creditRef
      || !current.creditSource
      || current.creditAmount <= 0
    ) {
      throw new Error("service_media_pending_charge_metadata_missing");
    }

    const ledger = current.creditSource === "personal"
      ? await client.query<{ owner_id: string; actor_user_id: string | null; delta: number | string }>(
          `SELECT user_id::text AS owner_id, NULL::text AS actor_user_id, delta
             FROM credit_ledger
            WHERE ref = $1
            LIMIT 1`,
          [current.creditRef],
        )
      : await client.query<{ owner_id: string; actor_user_id: string | null; delta: number | string }>(
          `SELECT organization_id::text AS owner_id, actor_user_id::text, delta
             FROM enterprise_credit_ledger
            WHERE ref = $1
            LIMIT 1`,
          [current.creditRef],
        );

    const entry = ledger.rows[0];
    if (entry) {
      const expectedOwner = current.creditSource === "personal"
        ? current.creditUserId
        : current.creditOrganizationId;
      const ownerMatches = expectedOwner !== null && entry.owner_id === expectedOwner;
      const actorMatches = current.creditSource === "personal"
        || entry.actor_user_id === current.creditUserId;
      if (!ownerMatches || !actorMatches || Number(entry.delta) !== -current.creditAmount) {
        throw new Error("service_media_credit_ref_mismatch");
      }
      const updated = await client.query<JobRow>(
        `UPDATE service_media_jobs
            SET credit_state = 'charged', updated_at = now()
          WHERE id = $1 AND credit_state = 'pending'
          RETURNING ${JOB_COLUMNS}`,
        [id],
      );
      return updated.rows[0] ? mapJob(updated.rows[0]) : current;
    }

    await client.query(`DELETE FROM service_media_idempotency WHERE job_id = $1`, [id]);
    await client.query(
      `DELETE FROM service_media_jobs
        WHERE id = $1
          AND state = 'queued'
          AND credit_state = 'pending'`,
      [id],
    );
    return null;
  });
}

export async function claimServiceMediaJobRefund(id: string): Promise<RefundableServiceMediaJob | null> {
  return transaction(async (client) => {
    const updated = await client.query<JobRow>(
      `UPDATE service_media_jobs
          SET credit_state = 'refunding', updated_at = now()
        WHERE id = $1
          AND credit_state IN ('charged', 'refunding')
          AND state IN ('failed', 'cancelled')
        RETURNING ${JOB_COLUMNS}`,
      [id],
    );
    if (!updated.rows[0]) return null;

    const current = mapJob(updated.rows[0]);
    if (!current.creditUserId || !current.creditRef || !current.creditSource || current.creditState !== "refunding") {
      return null;
    }
    if (current.creditState === "refunding") {
      return current as RefundableServiceMediaJob;
    }
    return null;
  });
}

export async function listServiceMediaJobsNeedingRefund(limit = 50): Promise<string[]> {
  const pool = getPool();
  if (!pool) return [];
  const boundedLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
  const { rows } = await pool.query<{ id: string }>(
    `SELECT id
       FROM service_media_jobs
      WHERE state IN ('failed', 'cancelled')
        AND credit_state IN ('charged', 'refunding')
      ORDER BY updated_at ASC
      LIMIT $1`,
    [boundedLimit],
  );
  return rows.map((row) => row.id);
}

export async function markServiceMediaJobRefunded(id: string): Promise<void> {
  await transaction(async (client) => {
    const locked = await client.query<JobRow>(
      `SELECT ${JOB_COLUMNS} FROM service_media_jobs WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (!locked.rows[0]) return;

    const current = mapJob(locked.rows[0]);
    if (current.creditState === "refunded") return;
    if (current.creditState !== "refunding") return;

    await client.query(
      `UPDATE service_media_jobs
          SET credit_state = 'refunded', updated_at = now()
        WHERE id = $1`,
      [id],
    );
  });
}

export async function markServiceMediaJobSucceeded(id: string, result: ServiceMediaResult): Promise<ServiceMediaJob | null> {
  return transaction(async (client) => {
    const locked = await client.query<JobRow>(`SELECT ${JOB_COLUMNS} FROM service_media_jobs WHERE id = $1 FOR UPDATE`, [id]);
    if (!locked.rows[0]) return null;
    const current = mapJob(locked.rows[0]);
    if (current.state !== "running") return current;
    const updated = await client.query<JobRow>(
      `UPDATE service_media_jobs
          SET state = 'succeeded', result = $2::jsonb, error_code = NULL, error_message = NULL,
              completed_at = now(), updated_at = now()
        WHERE id = $1 AND state = 'running'
        RETURNING ${JOB_COLUMNS}`,
      [id, JSON.stringify(result)],
    );
    const job = mapJob(updated.rows[0]!);
    await appendServiceMediaEvent(client, id, "succeeded", "succeeded", { output_count: result.outputUrls.length });
    await recordServiceMediaLedger(client, job, "succeeded", { output_count: result.outputUrls.length });
    return job;
  });
}

export async function markServiceMediaJobFailed(
  id: string,
  code: Extract<ServiceMediaErrorCode, "PROVIDER_NOT_CONFIGURED" | "PROVIDER_RATE_LIMITED" | "PROVIDER_REQUEST_FAILED">,
  message: string,
): Promise<ServiceMediaJob | null> {
  return transaction(async (client) => {
    const locked = await client.query<JobRow>(`SELECT ${JOB_COLUMNS} FROM service_media_jobs WHERE id = $1 FOR UPDATE`, [id]);
    if (!locked.rows[0]) return null;
    const current = mapJob(locked.rows[0]);
    if (current.state !== "running") return current;
    const updated = await client.query<JobRow>(
      `UPDATE service_media_jobs
          SET state = 'failed', error_code = $2, error_message = $3,
              completed_at = now(), updated_at = now()
        WHERE id = $1 AND state = 'running'
        RETURNING ${JOB_COLUMNS}`,
      [id, code, message.slice(0, 256)],
    );
    const job = mapJob(updated.rows[0]!);
    await appendServiceMediaEvent(client, id, "failed", "failed", { code });
    await recordServiceMediaLedger(client, job, "failed", { code });
    return job;
  });
}

export async function failStaleRunningServiceMediaJobs(
  staleSeconds = 1_800,
  limit = 50,
): Promise<string[]> {
  if (!getPool()) return [];
  const safeStaleSeconds = Math.max(60, Math.trunc(staleSeconds));
  const safeLimit = Math.max(1, Math.min(100, Math.trunc(limit)));

  return transaction(async (client) => {
    const stale = await client.query<JobRow>(
      `SELECT ${JOB_COLUMNS}
         FROM service_media_jobs
        WHERE state = 'running'
          AND started_at IS NOT NULL
          AND started_at <= now() - ($1 * interval '1 second')
        ORDER BY started_at ASC
        LIMIT $2
        FOR UPDATE SKIP LOCKED`,
      [safeStaleSeconds, safeLimit],
    );

    const failedIds: string[] = [];
    for (const row of stale.rows) {
      const current = mapJob(row);
      const updated = await client.query<JobRow>(
        `UPDATE service_media_jobs
            SET state = 'failed',
                error_code = 'PROVIDER_REQUEST_FAILED',
                error_message = 'Media task execution was interrupted',
                completed_at = now(),
                updated_at = now()
          WHERE id = $1 AND state = 'running'
          RETURNING ${JOB_COLUMNS}`,
        [current.id],
      );
      if (!updated.rows[0]) continue;
      const job = mapJob(updated.rows[0]);
      await appendServiceMediaEvent(client, job.id, "failed", "failed", {
        code: "PROVIDER_REQUEST_FAILED",
        recovered: true,
      });
      await recordServiceMediaLedger(client, job, "failed", {
        code: "PROVIDER_REQUEST_FAILED",
        recovered: true,
      });
      failedIds.push(job.id);
    }
    return failedIds;
  });
}

export async function cancelServiceMediaJob(
  principal: ServiceMediaOwnerPrincipal,
  id: string,
): Promise<ServiceMediaJob> {
  return transaction(async (client) => {
    let locked;
    if (isAccountMediaPrincipal(principal)) {
      locked = await client.query<JobRow>(
        `SELECT ${JOB_COLUMNS}
           FROM service_media_jobs
          WHERE api_client_id = $1 AND workspace_id = $2 AND id = $3
          FOR UPDATE`,
        [principal.clientId, principal.workspaceId, id],
      );
    } else {
      locked = await client.query<JobRow>(
        `SELECT ${JOB_COLUMNS}
           FROM service_media_jobs
          WHERE id = $1 AND service_account_id = $2 AND workspace_id = $3
          FOR UPDATE`,
        [id, principal.serviceAccountId, principal.workspaceId],
      );
    }

    if (!locked.rows[0]) throw new ServiceMediaError("JOB_NOT_FOUND", 404, "Media job was not found");
    const current = mapJob(locked.rows[0]);
    if (["succeeded", "failed", "cancelled"].includes(current.state)) {
      throw new ServiceMediaError("JOB_NOT_CANCELLABLE", 409, "Media job can no longer be cancelled");
    }
    const updated = await client.query<JobRow>(
      `UPDATE service_media_jobs
          SET state = 'cancelled', cancelled_at = now(), updated_at = now()
        WHERE id = $1
        RETURNING ${JOB_COLUMNS}`,
      [id],
    );
    const job = mapJob(updated.rows[0]!);
    await appendServiceMediaEvent(client, id, "cancelled", "cancelled");
    await recordServiceMediaLedger(client, job, "cancelled");
    return job;
  });
}

export async function listServiceMediaEventsAfter(
  principal: ServiceMediaOwnerPrincipal,
  id: string,
  lastEventId: string | null,
): Promise<ServiceMediaEvent[]> {
  const pool = getPool();
  if (!pool) storageUnavailable();
  const eventId = lastEventId && /^\d+$/.test(lastEventId) ? lastEventId : "0";

  if (isAccountMediaPrincipal(principal)) {
    const { rows } = await pool.query<EventRow>(
      `SELECT e.id, e.job_id, e.state, e.type, e.data, e.created_at
         FROM service_media_events e
         INNER JOIN service_media_jobs j ON j.id = e.job_id
        WHERE e.job_id = $1 AND e.id > $2
          AND j.api_client_id = $3 AND j.workspace_id = $4
        ORDER BY e.id ASC`,
      [id, eventId, principal.clientId, principal.workspaceId],
    );
    return rows.map(mapEvent);
  }

  const { rows } = await pool.query<EventRow>(
    `SELECT e.id, e.job_id, e.state, e.type, e.data, e.created_at
       FROM service_media_events e
       INNER JOIN service_media_jobs j ON j.id = e.job_id
      WHERE e.job_id = $1 AND e.id > $2
        AND j.service_account_id = $3 AND j.workspace_id = $4
      ORDER BY e.id ASC`,
    [id, eventId, principal.serviceAccountId, principal.workspaceId],
  );
  return rows.map(mapEvent);
}
