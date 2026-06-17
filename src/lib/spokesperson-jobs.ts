// spokesperson_jobs data-access layer — persists one 复刻 job across the 6 steps
// so a long-running pipeline can be resumed / polled and credits reconciled.
//
// Fail-soft: every helper returns null/[] (with a server-side log) when the pool
// is unconfigured (DATABASE_URL unset) OR the query errors, so the wizard
// degrades to an in-memory flow instead of 500-ing. The spokesperson_jobs table
// lives on the self-hosted PG (converged from Supabase in the PG migration).
// All queries parameterised; jsonb columns are written as ::jsonb-cast strings.

import { getPool } from "@/lib/pg";

export type SpokespersonStatus =
  | "draft"
  | "extracting"
  | "rewriting"
  | "tts"
  | "rendering"
  | "done"
  | "failed";

// Free-form per-stage inputs/outputs kept in jsonb so we don't migrate the
// schema every time a stage gains a field. Typed loosely on purpose.
export interface SpokespersonInputs {
  sourceUrl?: string; // 抖音/小红书 link (extraction — stubbed)
  sourceScript?: string; // raw script (pasted or ASR'd)
  product?: string; // user's product / selling points
  platform?: string;
  ratio?: string;
  clipUrl?: string; // user's uploaded clip (fal cdn) — lipsync source
  sampleAudioUrl?: string; // audio used for voice clone (fal cdn)
  [k: string]: unknown;
}

export interface SpokespersonOutputs {
  rewritten?: string; // stage 3
  voiceId?: string; // stage 1 (clone) — preset id or custom_voice_id
  voicePreviewUrl?: string;
  audioUrl?: string; // stage 4 (TTS) — fal cdn
  falRequestId?: string; // stage 5 async submit
  falModel?: string; // stage 5 poll model
  resultUrl?: string; // stage 6 final video
  [k: string]: unknown;
}

export interface SpokespersonJob {
  id: string;
  user_id: string;
  status: SpokespersonStatus;
  stage: string | null;
  inputs: SpokespersonInputs;
  outputs: SpokespersonOutputs;
  error: string | null;
  credits_spent: number;
  created_at: string;
  updated_at: string;
}

const COLUMNS =
  "id, user_id, status, stage, inputs, outputs, error, credits_spent, created_at, updated_at";

function normalize(row: Record<string, unknown> | null | undefined): SpokespersonJob | null {
  if (!row) return null;
  return {
    ...(row as unknown as SpokespersonJob),
    // pg returns BIGINT as string — coerce the numeric column.
    credits_spent: Number(row.credits_spent ?? 0),
    inputs: (row.inputs as SpokespersonInputs) ?? {},
    outputs: (row.outputs as SpokespersonOutputs) ?? {},
  };
}

/** Create a draft job for a user. Returns null if the DB is unavailable. */
export async function createJob(
  userId: string,
  inputs: SpokespersonInputs = {},
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `INSERT INTO spokesperson_jobs (user_id, status, inputs)
         VALUES ($1, 'draft', $2::jsonb)
       RETURNING ${COLUMNS}`,
      [userId, JSON.stringify(inputs)],
    );
    return normalize(rows[0] as Record<string, unknown>);
  } catch (err) {
    console.error("[spokesperson_jobs] createJob failed:", String(err));
    return null;
  }
}

/** Read a job (scoped to its owner). */
export async function getJob(id: string, userId: string): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `SELECT ${COLUMNS} FROM spokesperson_jobs WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (err) {
    console.error("[spokesperson_jobs] getJob failed:", String(err));
    return null;
  }
}

export interface JobPatch {
  status?: SpokespersonStatus;
  stage?: string | null;
  error?: string | null;
  inputs?: SpokespersonInputs; // merged shallow-ly with existing
  outputs?: SpokespersonOutputs; // merged shallow-ly with existing
  creditsDelta?: number; // added to credits_spent
}

/**
 * Patch a job: shallow-merges inputs/outputs jsonb (so a stage only sends its
 * own fields), bumps credits_spent by creditsDelta, sets status/stage/error,
 * touches updated_at. Owner-scoped. Returns the fresh row or null.
 */
export async function patchJob(
  id: string,
  userId: string,
  patch: JobPatch,
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const current = await getJob(id, userId);
    if (!current) return null;

    const sets: string[] = ["updated_at = now()"];
    const params: unknown[] = [];
    const push = (col: string, val: unknown, cast = "") => {
      params.push(val);
      sets.push(`${col} = $${params.length}${cast}`);
    };

    if (patch.status !== undefined) push("status", patch.status);
    if (patch.stage !== undefined) push("stage", patch.stage);
    if (patch.error !== undefined) push("error", patch.error);
    if (patch.inputs) push("inputs", JSON.stringify({ ...current.inputs, ...patch.inputs }), "::jsonb");
    if (patch.outputs) push("outputs", JSON.stringify({ ...current.outputs, ...patch.outputs }), "::jsonb");
    if (patch.creditsDelta) push("credits_spent", (current.credits_spent || 0) + patch.creditsDelta);

    params.push(id);
    const idIdx = params.length;
    params.push(userId);
    const userIdx = params.length;

    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs SET ${sets.join(", ")}
         WHERE id = $${idIdx} AND user_id = $${userIdx}
       RETURNING ${COLUMNS}`,
      params,
    );
    return normalize(rows[0] as Record<string, unknown>);
  } catch (err) {
    console.error("[spokesperson_jobs] patchJob failed:", String(err));
    return null;
  }
}

/** Recent jobs for a user (history list). */
export async function listJobs(userId: string, limit = 20): Promise<SpokespersonJob[]> {
  const pool = getPool();
  if (!pool) return [];
  try {
    const { rows } = await pool.query(
      `SELECT ${COLUMNS} FROM spokesperson_jobs
         WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [userId, limit],
    );
    return rows.map((r) => normalize(r as Record<string, unknown>)!).filter(Boolean);
  } catch (err) {
    console.error("[spokesperson_jobs] listJobs failed:", String(err));
    return [];
  }
}
