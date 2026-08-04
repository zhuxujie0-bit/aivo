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
import type { ServiceMediaPrincipal } from "@/lib/service-media/auth";

type Queryable = Pool | PoolClient;
export type ServiceMediaEventType = "queued" | "started" | "succeeded" | "failed" | "cancelled" | "heartbeat";

export type ServiceMediaJob = {
  id: string;
  serviceAccountId: string;
  workspaceId: string;
  operation: ServiceMediaOperation;
  state: ServiceMediaState;
  request: CreateServiceMediaJob;
  result: ServiceMediaResult | null;
  errorCode: ServiceMediaErrorCode | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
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
  workspace_id: string;
  operation: ServiceMediaOperation;
  state: ServiceMediaState;
  request_snapshot: CreateServiceMediaJob | string;
  result: ServiceMediaResult | string | null;
  error_code: ServiceMediaErrorCode | null;
  error_message: string | null;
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
  id, service_account_id, workspace_id, operation, state, request_snapshot,
  result, error_code, error_message, created_at, updated_at, started_at,
  completed_at, cancelled_at`;

function storageUnavailable(): never {
  throw new ServiceMediaError("PROVIDER_REQUEST_FAILED", 502, "Service task storage is unavailable");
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
    workspaceId: row.workspace_id,
    operation: row.operation,
    state: row.state,
    request: json<CreateServiceMediaJob>(row.request_snapshot)!,
    result: json<ServiceMediaResult>(row.result),
    errorCode: row.error_code,
    errorMessage: row.error_message,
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

/** Audit only.  AIVOYA owns customer quota; no browser-user credit code is used. */
export async function recordServiceMediaLedger(
  db: Queryable,
  job: Pick<ServiceMediaJob, "id" | "serviceAccountId" | "workspaceId" | "operation">,
  entryType: "queued" | "started" | "succeeded" | "failed" | "cancelled",
  costMetadata: Record<string, unknown> = {},
): Promise<void> {
  await db.query(
    `INSERT INTO service_media_ledger
      (job_id, service_account_id, workspace_id, operation, entry_type, cost_metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [job.id, job.serviceAccountId, job.workspaceId, job.operation, entryType, JSON.stringify(costMetadata)],
  );
}

export async function createOrReplayServiceMediaJob(
  principal: ServiceMediaPrincipal,
  command: CreateServiceMediaJob,
  idempotencyKey: string,
): Promise<{ job: ServiceMediaJob; replayed: boolean }> {
  const requestFingerprint = fingerprint(command);
  return transaction(async (client) => {
    // Serialize a key across concurrent requests before reading it.  The
    // database unique constraint remains the final protection.
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext($1))",
      [`${principal.serviceAccountId}:${principal.workspaceId}:${idempotencyKey}`],
    );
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
       (id, service_account_id, workspace_id, operation, request_snapshot)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       RETURNING ${JOB_COLUMNS}`,
      [id, principal.serviceAccountId, principal.workspaceId, command.operation, JSON.stringify(command)],
    );
    const job = mapJob(inserted.rows[0]!);
    await client.query(
      `INSERT INTO service_media_idempotency
       (service_account_id, workspace_id, idempotency_key, request_fingerprint, job_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (service_account_id, workspace_id, idempotency_key) DO NOTHING`,
      [principal.serviceAccountId, principal.workspaceId, idempotencyKey, requestFingerprint, id],
    );
    await appendServiceMediaEvent(client, id, "queued", "queued", { operation: job.operation });
    await recordServiceMediaLedger(client, job, "queued");
    return { job, replayed: false };
  });
}

export async function findServiceMediaJob(principal: ServiceMediaPrincipal, id: string): Promise<ServiceMediaJob | null> {
  const pool = getPool();
  if (!pool) storageUnavailable();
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

export async function claimServiceMediaJob(id: string): Promise<ServiceMediaJob | null> {
  return transaction(async (client) => {
    const locked = await client.query<JobRow>(
      `SELECT ${JOB_COLUMNS} FROM service_media_jobs WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (!locked.rows[0]) return null;
    const current = mapJob(locked.rows[0]);
    if (current.state !== "queued") return current;
    const updated = await client.query<JobRow>(
      `UPDATE service_media_jobs
          SET state = 'running', started_at = now(), updated_at = now()
        WHERE id = $1
        RETURNING ${JOB_COLUMNS}`,
      [id],
    );
    const job = mapJob(updated.rows[0]!);
    await appendServiceMediaEvent(client, id, "running", "started", { operation: job.operation });
    await recordServiceMediaLedger(client, job, "started");
    return job;
  });
}

export async function markServiceMediaJobSucceeded(id: string, result: ServiceMediaResult): Promise<ServiceMediaJob | null> {
  return transaction(async (client) => {
    const locked = await client.query<JobRow>(`SELECT ${JOB_COLUMNS} FROM service_media_jobs WHERE id = $1 FOR UPDATE`, [id]);
    if (!locked.rows[0]) return null;
    const current = mapJob(locked.rows[0]);
    if (current.state === "cancelled") return current;
    const updated = await client.query<JobRow>(
      `UPDATE service_media_jobs
          SET state = 'succeeded', result = $2::jsonb, error_code = NULL, error_message = NULL,
              completed_at = now(), updated_at = now()
        WHERE id = $1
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
    if (current.state === "cancelled") return current;
    const updated = await client.query<JobRow>(
      `UPDATE service_media_jobs
          SET state = 'failed', error_code = $2, error_message = $3,
              completed_at = now(), updated_at = now()
        WHERE id = $1
        RETURNING ${JOB_COLUMNS}`,
      [id, code, message.slice(0, 256)],
    );
    const job = mapJob(updated.rows[0]!);
    await appendServiceMediaEvent(client, id, "failed", "failed", { code });
    await recordServiceMediaLedger(client, job, "failed", { code });
    return job;
  });
}

export async function cancelServiceMediaJob(principal: ServiceMediaPrincipal, id: string): Promise<ServiceMediaJob> {
  return transaction(async (client) => {
    const locked = await client.query<JobRow>(
      `SELECT ${JOB_COLUMNS}
         FROM service_media_jobs
        WHERE id = $1 AND service_account_id = $2 AND workspace_id = $3
        FOR UPDATE`,
      [id, principal.serviceAccountId, principal.workspaceId],
    );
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
  principal: ServiceMediaPrincipal,
  id: string,
  lastEventId: string | null,
): Promise<ServiceMediaEvent[]> {
  const pool = getPool();
  if (!pool) storageUnavailable();
  const eventId = lastEventId && /^\d+$/.test(lastEventId) ? lastEventId : "0";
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
