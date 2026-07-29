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
  sourceUrl?: string; // original share link used as the script source
  sourceMediaUrl?: string; // server-resolved media used only for transcription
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
  voiceCloneId?: string;
  voiceCloneAttemptId?: string;
  voiceCloneInputHash?: string;
  voiceCloneChargeRef?: string;
  voiceCloneRefunded?: boolean;
  asrAttemptId?: string;
  asrInputHash?: string;
  asrChargeRef?: string;
  asrProviderRequestId?: string;
  asrProviderModel?: string;
  asrProviderCharged?: boolean;
  asrScript?: string;
  asrLanguage?: string;
  asrDurationSecs?: number;
  asrCreditsAttemptId?: string;
  ttsAttemptId?: string;
  ttsInputHash?: string;
  ttsChargeRef?: string;
  ttsProviderRequestId?: string;
  ttsProviderModel?: string;
  ttsProviderCharged?: boolean;
  ttsProviderText?: string;
  ttsProviderVoiceId?: string;
  ttsProviderLang?: string;
  ttsProviderSpeed?: number;
  ttsDurationMs?: number;
  ttsTranslatedText?: string;
  ttsCreditsAttemptId?: string;
  audioUrl?: string; // stage 4 (TTS) — fal cdn
  falRequestId?: string; // stage 5 async submit
  falModel?: string; // stage 5 poll model
  renderAttemptId?: string;
  renderAssetId?: string;
  resultUrl?: string; // stage 6 final video
  [k: string]: unknown;
}

const DOWNSTREAM_OUTPUT_KEYS = [
  "voiceId",
  "voicePreviewUrl",
  "voiceCloneId",
  "voiceCloneAttemptId",
  "voiceCloneChargeRef",
  "voiceCloneRefunded",
  "ttsAttemptId",
  "ttsInputHash",
  "ttsChargeRef",
  "ttsDurationMs",
  "ttsTranslatedText",
  "ttsProviderVoiceId",
  "ttsProviderLang",
  "ttsProviderSpeed",
  "audioUrl",
  "falRequestId",
  "falModel",
  "renderAttemptId",
  "renderAssetId",
  "resultUrl",
] as const;

function jsonbRemoveExpression(column: string, keys: readonly string[]): string {
  return keys.reduce((expression, key) => `${expression} - '${key}'`, column);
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
// Fal retries callbacks for up to two hours. Keep accepted/possibly accepted
// attempts reserved for at least that window so a slow queue cannot be
// mistaken for an abandoned request and charged again.
const STAGE_CLAIM_TTL = "interval '2 hours'";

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
  creditsRef?: string; // makes creditsDelta idempotent across persistence retries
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
    const sets: string[] = ["updated_at = now()"];
    const params: unknown[] = [];
    const valueParam = (val: unknown): string => {
      params.push(val);
      return `$${params.length}`;
    };

    if (patch.status !== undefined) sets.push(`status = ${valueParam(patch.status)}`);
    if (patch.stage !== undefined) sets.push(`stage = ${valueParam(patch.stage)}`);
    if (patch.error !== undefined) sets.push(`error = ${valueParam(patch.error)}`);
    if (patch.inputs) {
      sets.push(
        `inputs = COALESCE(inputs, '{}'::jsonb) || ${valueParam(JSON.stringify(patch.inputs))}::jsonb`,
      );
    }

    const outputMerges: string[] = [];
    if (patch.outputs) {
      outputMerges.push(`${valueParam(JSON.stringify(patch.outputs))}::jsonb`);
    }
    if (patch.creditsDelta && patch.creditsRef) {
      const creditRefParam = valueParam(patch.creditsRef);
      outputMerges.push(
        `jsonb_build_object(
          'creditAttempts',
          COALESCE(outputs->'creditAttempts', '{}'::jsonb)
            || jsonb_build_object(${creditRefParam}::text, true)
        )`,
      );
      const amountParam = valueParam(Math.max(0, patch.creditsDelta));
      sets.push(
        `credits_spent = credits_spent + CASE
          WHEN COALESCE(outputs->'creditAttempts', '{}'::jsonb) ? ${creditRefParam}
          THEN 0 ELSE ${amountParam} END`,
      );
    } else if (patch.creditsDelta) {
      sets.push(`credits_spent = credits_spent + ${valueParam(Math.max(0, patch.creditsDelta))}`);
    }
    if (outputMerges.length) {
      sets.push(`outputs = COALESCE(outputs, '{}'::jsonb) || ${outputMerges.join(" || ")}`);
    }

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

/** Bind uploaded spokesperson media server-side and invalidate every derived result. */
export async function bindSpokespersonMedia(
  id: string,
  userId: string,
  role: "clip" | "sample",
  media: { url: string; cloneAudioUrl?: string },
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool || !id || !userId || !media.url) return null;
  const inputPatch = role === "clip"
    ? { clipUrl: media.url, sampleAudioUrl: media.cloneAudioUrl || media.url }
    : { sampleAudioUrl: media.url };
  const clearOutputs = jsonbRemoveExpression("COALESCE(outputs, '{}'::jsonb)", DOWNSTREAM_OUTPUT_KEYS);
  try {
    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs
          SET status = 'draft',
              stage = 'media-bound',
              error = NULL,
              inputs = COALESCE(inputs, '{}'::jsonb) || $3::jsonb,
              outputs = ${clearOutputs},
              updated_at = now()
        WHERE id = $1 AND user_id = $2
        RETURNING ${COLUMNS}`,
      [id, userId, JSON.stringify(inputPatch)],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (error) {
    console.error("[spokesperson_jobs] bindSpokespersonMedia failed:", String(error));
    return null;
  }
}

/** Bind server-resolved link media without replacing the avatar or voice sample. */
export async function bindSpokespersonSourceMedia(
  id: string,
  userId: string,
  sourceUrl: string,
  mediaUrl: string,
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool || !id || !userId || !sourceUrl || !mediaUrl) return null;
  const clearOutputKeys = [
    "asrAttemptId",
    "asrInputHash",
    "asrChargeRef",
    "asrProviderRequestId",
    "asrProviderModel",
    "asrProviderCharged",
    "asrScript",
    "asrLanguage",
    "asrDurationSecs",
    "asrCreditsAttemptId",
    ...DOWNSTREAM_OUTPUT_KEYS,
  ];
  const clearOutputs = jsonbRemoveExpression(
    "COALESCE(outputs, '{}'::jsonb)",
    clearOutputKeys,
  );
  try {
    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs
          SET status = 'draft',
              stage = 'source-media-bound',
              error = NULL,
              inputs = (COALESCE(inputs, '{}'::jsonb) - 'sourceScript') || $3::jsonb,
              outputs = ${clearOutputs},
              updated_at = now()
        WHERE id = $1 AND user_id = $2
        RETURNING ${COLUMNS}`,
      [id, userId, JSON.stringify({ sourceUrl, sourceMediaUrl: mediaUrl })],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (error) {
    console.error("[spokesperson_jobs] bindSpokespersonSourceMedia failed:", String(error));
    return null;
  }
}

export async function claimAsrJob(
  id: string,
  userId: string,
  attemptId: string,
  inputHash: string,
  chargeRef: string,
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool || !id || !userId || !attemptId || !inputHash || !chargeRef) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs
          SET status = 'extracting',
              stage = 'asr-submitting',
              error = NULL,
              outputs = (
                COALESCE(outputs, '{}'::jsonb)
                  - 'asrProviderRequestId'
                  - 'asrProviderModel'
                  - 'asrProviderCharged'
              ) || $3::jsonb,
              updated_at = now()
        WHERE id = $1
          AND user_id = $2
          AND (
            stage IS NULL
            OR stage NOT IN ('asr-submitting', 'asr-processing')
            OR (
              updated_at < now() - ${STAGE_CLAIM_TTL}
              AND COALESCE(outputs->>'asrProviderRequestId', '') = ''
            )
          )
          AND COALESCE(outputs->>'asrAttemptId', '') <> $4
        RETURNING ${COLUMNS}`,
      [
        id,
        userId,
        JSON.stringify({ asrAttemptId: attemptId, asrInputHash: inputHash, asrChargeRef: chargeRef }),
        attemptId,
      ],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (error) {
    console.error("[spokesperson_jobs] claimAsrJob failed:", String(error));
    return null;
  }
}

export async function markAsrProviderRequest(
  id: string,
  userId: string,
  attemptId: string,
  requestId: string,
  model: string,
  charged: boolean,
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool || !id || !userId || !attemptId || !requestId || !model) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs
          SET status = CASE
                WHEN stage IN ('asr-submitting', 'asr-processing') THEN 'extracting'
                ELSE status
              END,
              stage = CASE
                WHEN stage IN ('asr-submitting', 'asr-processing') THEN 'asr-processing'
                ELSE stage
              END,
              error = NULL,
              outputs = COALESCE(outputs, '{}'::jsonb) || $4::jsonb,
              updated_at = now()
        WHERE id = $1
          AND user_id = $2
          AND outputs->>'asrAttemptId' = $3
          AND stage IN ('asr-submitting', 'asr-processing')
        RETURNING ${COLUMNS}`,
      [
        id,
        userId,
        attemptId,
        JSON.stringify({
          asrProviderRequestId: requestId,
          asrProviderModel: model,
          asrProviderCharged: charged,
        }),
      ],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (error) {
    console.error("[spokesperson_jobs] markAsrProviderRequest failed:", String(error));
    return null;
  }
}

export async function completeAsrJob(
  id: string,
  userId: string,
  attemptId: string,
  result: { script: string; language?: string; durationSecs?: number },
  creditsDelta: number,
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool || !id || !userId || !attemptId || !result.script) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs
          SET status = CASE
                WHEN stage IN ('asr-submitting', 'asr-processing') THEN 'extracting'
                ELSE status
              END,
              stage = CASE
                WHEN stage IN ('asr-submitting', 'asr-processing') THEN 'extracted'
                ELSE stage
              END,
              error = NULL,
              inputs = COALESCE(inputs, '{}'::jsonb) || $4::jsonb,
              outputs = COALESCE(outputs, '{}'::jsonb) || $5::jsonb
                || jsonb_build_object('asrCreditsAttemptId', $3::text),
              credits_spent = credits_spent + CASE
                WHEN COALESCE(outputs->>'asrCreditsAttemptId', '') = $3 THEN 0
                ELSE $6
              END,
              updated_at = now()
        WHERE id = $1
          AND user_id = $2
          AND outputs->>'asrAttemptId' = $3
          AND stage IN ('asr-submitting', 'asr-processing')
        RETURNING ${COLUMNS}`,
      [
        id,
        userId,
        attemptId,
        JSON.stringify({ sourceScript: result.script }),
        JSON.stringify({
          asrScript: result.script,
          asrLanguage: result.language,
          asrDurationSecs: result.durationSecs,
        }),
        Math.max(0, creditsDelta),
      ],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (error) {
    console.error("[spokesperson_jobs] completeAsrJob failed:", String(error));
    return null;
  }
}

export async function claimTtsJob(
  id: string,
  userId: string,
  attemptId: string,
  inputHash: string,
  chargeRef: string,
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool || !id || !userId || !attemptId || !inputHash || !chargeRef) return null;
  const clearRender = jsonbRemoveExpression(
    "COALESCE(outputs, '{}'::jsonb)",
    [
      "audioUrl",
      "ttsDurationMs",
      "ttsTranslatedText",
      "ttsProviderRequestId",
      "ttsProviderModel",
      "ttsProviderCharged",
      "ttsProviderText",
      "ttsProviderVoiceId",
      "ttsProviderLang",
      "ttsProviderSpeed",
      "falRequestId",
      "falModel",
      "renderAttemptId",
      "renderAssetId",
      "resultUrl",
    ],
  );
  try {
    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs
          SET status = 'tts',
              stage = 'tts-submitting',
              error = NULL,
              outputs = ${clearRender} || $3::jsonb,
              updated_at = now()
        WHERE id = $1
          AND user_id = $2
          AND (
            stage IS NULL
            OR stage NOT IN ('tts-submitting', 'tts-processing')
            OR (
              updated_at < now() - ${STAGE_CLAIM_TTL}
              AND COALESCE(outputs->>'ttsProviderRequestId', '') = ''
            )
          )
          AND COALESCE(outputs->>'ttsAttemptId', '') <> $4
        RETURNING ${COLUMNS}`,
      [
        id,
        userId,
        JSON.stringify({ ttsAttemptId: attemptId, ttsInputHash: inputHash, ttsChargeRef: chargeRef }),
        attemptId,
      ],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (error) {
    console.error("[spokesperson_jobs] claimTtsJob failed:", String(error));
    return null;
  }
}

/** Persist every input needed to finish a provider callback before submission. */
export async function prepareTtsProviderInput(
  id: string,
  userId: string,
  attemptId: string,
  input: {
    spokenText: string;
    voiceId: string;
    ttsLang: string;
    speed: number;
  },
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (
    !pool
    || !id
    || !userId
    || !attemptId
    || !input.spokenText
    || !input.voiceId
  ) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs
          SET outputs = COALESCE(outputs, '{}'::jsonb) || $4::jsonb,
              updated_at = now()
        WHERE id = $1
          AND user_id = $2
          AND stage = 'tts-submitting'
          AND outputs->>'ttsAttemptId' = $3
        RETURNING ${COLUMNS}`,
      [
        id,
        userId,
        attemptId,
        JSON.stringify({
          ttsProviderText: input.spokenText,
          ttsProviderVoiceId: input.voiceId,
          ttsProviderLang: input.ttsLang,
          ttsProviderSpeed: input.speed,
        }),
      ],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (error) {
    console.error("[spokesperson_jobs] prepareTtsProviderInput failed:", String(error));
    return null;
  }
}

export async function markTtsProviderRequest(
  id: string,
  userId: string,
  attemptId: string,
  requestId: string,
  model: string,
  charged: boolean,
  spokenText: string,
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool || !id || !userId || !attemptId || !requestId || !model || !spokenText) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs
          SET status = CASE
                WHEN stage IN ('tts-submitting', 'tts-processing') THEN 'tts'
                ELSE status
              END,
              stage = CASE
                WHEN stage IN ('tts-submitting', 'tts-processing') THEN 'tts-processing'
                ELSE stage
              END,
              error = NULL,
              outputs = COALESCE(outputs, '{}'::jsonb) || $4::jsonb,
              updated_at = now()
        WHERE id = $1
          AND user_id = $2
          AND outputs->>'ttsAttemptId' = $3
          AND stage IN ('tts-submitting', 'tts-processing')
        RETURNING ${COLUMNS}`,
      [
        id,
        userId,
        attemptId,
        JSON.stringify({
          ttsProviderRequestId: requestId,
          ttsProviderModel: model,
          ttsProviderCharged: charged,
          ttsProviderText: spokenText,
        }),
      ],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (error) {
    console.error("[spokesperson_jobs] markTtsProviderRequest failed:", String(error));
    return null;
  }
}

export async function completeTtsJob(
  id: string,
  userId: string,
  attemptId: string,
  result: {
    audioUrl: string;
    voiceId: string;
    ttsLang: string;
    durationMs?: number;
    translatedText?: string;
  },
  creditsDelta: number,
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool || !id || !userId || !attemptId || !result.audioUrl) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs
          SET status = CASE
                WHEN stage IN ('tts-submitting', 'tts-processing') THEN 'tts'
                ELSE status
              END,
              stage = CASE
                WHEN stage IN ('tts-submitting', 'tts-processing') THEN 'tts'
                ELSE stage
              END,
              error = NULL,
              outputs = COALESCE(outputs, '{}'::jsonb) || $4::jsonb
                || jsonb_build_object('ttsCreditsAttemptId', $3::text),
              credits_spent = credits_spent + CASE
                WHEN COALESCE(outputs->>'ttsCreditsAttemptId', '') = $3 THEN 0
                ELSE $5
              END,
              updated_at = now()
        WHERE id = $1
          AND user_id = $2
          AND outputs->>'ttsAttemptId' = $3
          AND stage IN ('tts-submitting', 'tts-processing')
        RETURNING ${COLUMNS}`,
      [
        id,
        userId,
        attemptId,
        JSON.stringify({
          audioUrl: result.audioUrl,
          voiceId: result.voiceId,
          ttsLang: result.ttsLang,
          ttsDurationMs: result.durationMs,
          ttsTranslatedText: result.translatedText,
        }),
        Math.max(0, creditsDelta),
      ],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (error) {
    console.error("[spokesperson_jobs] completeTtsJob failed:", String(error));
    return null;
  }
}

export async function releaseStageClaim(
  id: string,
  userId: string,
  attemptKey: "asrAttemptId" | "ttsAttemptId",
  attemptId: string,
  error: string,
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool || !id || !userId || !attemptId) return null;
  const prefix = attemptKey === "asrAttemptId" ? "asr" : "tts";
  try {
    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs
          SET stage = $4,
              error = $5,
              outputs = COALESCE(outputs, '{}'::jsonb)
                - '${prefix}InputHash'
                - '${prefix}ChargeRef'
                - '${prefix}ProviderRequestId'
                - '${prefix}ProviderModel'
                - '${prefix}ProviderCharged',
              updated_at = now()
        WHERE id = $1
          AND user_id = $2
          AND outputs->>'${attemptKey}' = $3
          AND stage IN ('${prefix}-submitting', '${prefix}-processing')
        RETURNING ${COLUMNS}`,
      [id, userId, attemptId, `${prefix}-failed`, error.slice(0, 2000)],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (releaseError) {
    console.error("[spokesperson_jobs] releaseStageClaim failed:", String(releaseError));
    return null;
  }
}

/** Mark a terminal clone failure while keeping the attempt id single-use. */
export async function failVoiceCloneJob(
  id: string,
  userId: string,
  cloneId: string,
  error: string,
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool || !id || !userId || !cloneId) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs
          SET status = 'failed',
              stage = 'voice-clone-failed',
              error = $4,
              outputs = (
                COALESCE(outputs, '{}'::jsonb)
                  - 'voiceCloneId'
                  - 'voiceId'
                  - 'voicePreviewUrl'
                  - 'voiceCloneInputHash'
                  - 'voiceCloneChargeRef'
              ) || $5::jsonb,
              updated_at = now()
        WHERE id = $1
          AND user_id = $2
          AND outputs->>'voiceCloneId' = $3
          AND stage IN ('voice-clone-submitting', 'voice-cloning')
        RETURNING ${COLUMNS}`,
      [
        id,
        userId,
        cloneId,
        error.slice(0, 2000),
        JSON.stringify({ voiceCloneRefunded: true }),
      ],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (failure) {
    console.error("[spokesperson_jobs] failVoiceCloneJob failed:", String(failure));
    return null;
  }
}

/**
 * Atomically claim one render submission for a job. Only the first concurrent
 * caller receives a row; later clicks/polls cannot submit another provider job.
 */
export async function claimRenderJob(
  id: string,
  userId: string,
  renderAttemptId: string,
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool || !id || !userId || !renderAttemptId) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs
          SET status = 'rendering',
              stage = 'render-submitting',
              error = NULL,
              outputs = COALESCE(outputs, '{}'::jsonb) || $3::jsonb,
              updated_at = now()
        WHERE id = $1
          AND user_id = $2
          AND (
            NOT (
              status = 'rendering'
              AND COALESCE(outputs->>'renderAttemptId', '') <> ''
            )
            OR (
              updated_at < now() - ${STAGE_CLAIM_TTL}
              AND COALESCE(outputs->>'falRequestId', '') = ''
            )
          )
          AND COALESCE(outputs->>'renderAttemptId', '') <> $4
        RETURNING ${COLUMNS}`,
      [id, userId, JSON.stringify({ renderAttemptId }), renderAttemptId],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (error) {
    console.error("[spokesperson_jobs] claimRenderJob failed:", String(error));
    return null;
  }
}

/** Atomically reserve one Fal voice-clone submission for this job. */
export async function claimVoiceCloneJob(
  id: string,
  userId: string,
  voiceCloneAttemptId: string,
  voiceCloneInputHash: string,
  voiceCloneChargeRef: string,
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (
    !pool
    || !id
    || !userId
    || !voiceCloneAttemptId
    || !voiceCloneInputHash
    || !voiceCloneChargeRef
  ) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs
          SET status = 'rewriting',
              stage = 'voice-clone-submitting',
              error = NULL,
              outputs = (
                COALESCE(outputs, '{}'::jsonb)
                  - 'voiceCloneId'
                  - 'voiceId'
                  - 'voicePreviewUrl'
                  - 'voiceCloneRefunded'
              ) || $3::jsonb,
              updated_at = now()
        WHERE id = $1
          AND user_id = $2
          AND (
            NOT (
              stage IN ('voice-clone-submitting', 'voice-cloning')
              AND COALESCE(outputs->>'voiceCloneAttemptId', '') <> ''
            )
            OR (
              updated_at < now() - ${STAGE_CLAIM_TTL}
              AND COALESCE(outputs->>'voiceCloneId', '') = ''
            )
          )
          AND COALESCE(outputs->>'voiceCloneAttemptId', '') <> $4
        RETURNING ${COLUMNS}`,
      [
        id,
        userId,
        JSON.stringify({
          voiceCloneAttemptId,
          voiceCloneInputHash,
          voiceCloneChargeRef,
          voiceCloneRefunded: false,
        }),
        voiceCloneAttemptId,
      ],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (error) {
    console.error("[spokesperson_jobs] claimVoiceCloneJob failed:", String(error));
    return null;
  }
}

/** Record an accepted clone request without regressing an already-completed job. */
export async function markVoiceCloneProviderRequest(
  id: string,
  userId: string,
  attemptId: string,
  requestId: string,
  charged: boolean,
  chargeRef: string,
  creditsDelta: number,
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool || !id || !userId || !attemptId || !requestId || !chargeRef) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs
          SET status = CASE
                WHEN stage = 'voice-cloned' THEN status
                ELSE 'rewriting'
              END,
              stage = CASE
                WHEN stage = 'voice-cloned' THEN stage
                ELSE 'voice-cloning'
              END,
              error = CASE
                WHEN stage = 'voice-cloned' THEN error
                ELSE NULL
              END,
              outputs = COALESCE(outputs, '{}'::jsonb)
                || $4::jsonb
                || jsonb_build_object(
                  'creditAttempts',
                  COALESCE(outputs->'creditAttempts', '{}'::jsonb)
                    || jsonb_build_object($5::text, true)
                ),
              credits_spent = credits_spent + CASE
                WHEN $6::boolean = false
                  OR COALESCE(outputs->'creditAttempts', '{}'::jsonb) ? $5
                THEN 0 ELSE $7
              END,
              updated_at = now()
        WHERE id = $1
          AND user_id = $2
          AND outputs->>'voiceCloneAttemptId' = $3
          AND stage IN ('voice-clone-submitting', 'voice-cloning')
        RETURNING ${COLUMNS}`,
      [
        id,
        userId,
        attemptId,
        JSON.stringify({
          voiceCloneId: requestId,
          voiceCloneRefunded: false,
        }),
        chargeRef,
        charged,
        Math.max(0, creditsDelta),
      ],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (error) {
    console.error("[spokesperson_jobs] markVoiceCloneProviderRequest failed:", String(error));
    return null;
  }
}

/** Complete only the still-active clone attempt; late success cannot revive a failed attempt. */
export async function completeVoiceCloneJob(
  id: string,
  userId: string,
  attemptId: string,
  requestId: string,
  result: { voiceId: string; previewUrl?: string },
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool || !id || !userId || !attemptId || !requestId || !result.voiceId) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs
          SET status = 'rewriting',
              stage = 'voice-cloned',
              error = NULL,
              outputs = COALESCE(outputs, '{}'::jsonb) || $5::jsonb,
              updated_at = now()
        WHERE id = $1
          AND user_id = $2
          AND outputs->>'voiceCloneAttemptId' = $3
          AND outputs->>'voiceCloneId' = $4
          AND stage IN ('voice-clone-submitting', 'voice-cloning')
        RETURNING ${COLUMNS}`,
      [
        id,
        userId,
        attemptId,
        requestId,
        JSON.stringify({
          voiceCloneId: requestId,
          voiceId: result.voiceId,
          voicePreviewUrl: result.previewUrl,
        }),
      ],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (error) {
    console.error("[spokesperson_jobs] completeVoiceCloneJob failed:", String(error));
    return null;
  }
}

/** Release a clone claim when no provider request was accepted. */
export async function releaseVoiceCloneClaim(
  id: string,
  userId: string,
  voiceCloneAttemptId: string,
  error: string,
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool || !id || !userId || !voiceCloneAttemptId) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs
          SET status = 'rewriting',
              stage = 'voice-clone-submit-failed',
              error = $4,
              outputs = COALESCE(outputs, '{}'::jsonb)
                - 'voiceCloneId'
                - 'voiceId'
                - 'voicePreviewUrl'
                - 'voiceCloneInputHash'
                - 'voiceCloneChargeRef'
                - 'voiceCloneRefunded',
              updated_at = now()
        WHERE id = $1
          AND user_id = $2
          AND outputs->>'voiceCloneAttemptId' = $3
        RETURNING ${COLUMNS}`,
      [id, userId, voiceCloneAttemptId, error.slice(0, 2000)],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (releaseError) {
    console.error("[spokesperson_jobs] releaseVoiceCloneClaim failed:", String(releaseError));
    return null;
  }
}

/** Release only the matching unsubmitted render claim after a pre-submit error. */
export async function releaseRenderClaim(
  id: string,
  userId: string,
  renderAttemptId: string,
  error: string,
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool || !id || !userId || !renderAttemptId) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs
          SET status = 'tts',
              stage = 'render-submit-failed',
              error = $4,
              outputs = COALESCE(outputs, '{}'::jsonb)
                - 'renderAssetId',
              updated_at = now()
        WHERE id = $1
          AND user_id = $2
          AND outputs->>'renderAttemptId' = $3
          AND COALESCE(outputs->>'falRequestId', '') = ''
        RETURNING ${COLUMNS}`,
      [id, userId, renderAttemptId, error.slice(0, 2000)],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (releaseError) {
    console.error("[spokesperson_jobs] releaseRenderClaim failed:", String(releaseError));
    return null;
  }
}

/** Complete the owner job linked to a server-reserved generated asset. */
export async function completeRenderJobByAsset(
  userId: string,
  assetId: string,
  resultUrl: string,
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool || !userId || !assetId || !resultUrl) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs
          SET status = 'done',
              stage = 'done',
              error = NULL,
              outputs = COALESCE(outputs, '{}'::jsonb) || $3::jsonb,
              updated_at = now()
        WHERE user_id = $1
          AND outputs->>'renderAssetId' = $2
          AND status IN ('rendering', 'done')
        RETURNING ${COLUMNS}`,
      [
        userId,
        assetId,
        JSON.stringify({ resultUrl, resultAssetId: assetId }),
      ],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (error) {
    console.error("[spokesperson_jobs] completeRenderJobByAsset failed:", String(error));
    return null;
  }
}

/** Fail the owner job linked to a server-reserved generated asset. */
export async function failRenderJobByAsset(
  userId: string,
  assetId: string,
  error: string,
): Promise<SpokespersonJob | null> {
  const pool = getPool();
  if (!pool || !userId || !assetId) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE spokesperson_jobs
          SET status = 'failed',
              stage = 'render-failed',
              error = $3,
              updated_at = now()
        WHERE user_id = $1
          AND outputs->>'renderAssetId' = $2
          AND status = 'rendering'
        RETURNING ${COLUMNS}`,
      [userId, assetId, error.slice(0, 2000)],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (failure) {
    console.error("[spokesperson_jobs] failRenderJobByAsset failed:", String(failure));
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
