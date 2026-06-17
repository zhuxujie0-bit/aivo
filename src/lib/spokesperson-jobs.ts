// spokesperson_jobs data-access layer — persists one 复刻 job across the 6 steps
// so a long-running pipeline can be resumed / polled and credits reconciled.
//
// Mirrors the fail-soft convention in src/lib/supabase.ts: every helper returns
// null/[] (with a server-side log) when Supabase is unconfigured OR the table
// hasn't been migrated yet, so the wizard degrades to an in-memory flow instead
// of 500-ing. Migration: supabase/migrations/0009_spokesperson_jobs.sql.

import { getSupabase } from "@/lib/supabase";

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

function normalize(row: Record<string, unknown> | null): SpokespersonJob | null {
  if (!row) return null;
  return {
    ...(row as unknown as SpokespersonJob),
    inputs: (row.inputs as SpokespersonInputs) ?? {},
    outputs: (row.outputs as SpokespersonOutputs) ?? {},
  };
}

/** Create a draft job for a user. Returns null if Supabase/table unavailable. */
export async function createJob(
  userId: string,
  inputs: SpokespersonInputs = {},
): Promise<SpokespersonJob | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("spokesperson_jobs")
    .insert({ user_id: userId, status: "draft", inputs })
    .select(COLUMNS)
    .single();
  if (error) {
    console.error("[spokesperson_jobs] createJob failed:", error.message);
    return null;
  }
  return normalize(data as Record<string, unknown>);
}

/** Read a job (scoped to its owner). */
export async function getJob(id: string, userId: string): Promise<SpokespersonJob | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("spokesperson_jobs")
    .select(COLUMNS)
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.error("[spokesperson_jobs] getJob failed:", error.message);
    return null;
  }
  return normalize(data as Record<string, unknown> | null);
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
  const supabase = getSupabase();
  if (!supabase) return null;

  const current = await getJob(id, userId);
  if (!current) return null;

  const next: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.status !== undefined) next.status = patch.status;
  if (patch.stage !== undefined) next.stage = patch.stage;
  if (patch.error !== undefined) next.error = patch.error;
  if (patch.inputs) next.inputs = { ...current.inputs, ...patch.inputs };
  if (patch.outputs) next.outputs = { ...current.outputs, ...patch.outputs };
  if (patch.creditsDelta) {
    next.credits_spent = (current.credits_spent || 0) + patch.creditsDelta;
  }

  const { data, error } = await supabase
    .from("spokesperson_jobs")
    .update(next)
    .eq("id", id)
    .eq("user_id", userId)
    .select(COLUMNS)
    .single();
  if (error) {
    console.error("[spokesperson_jobs] patchJob failed:", error.message);
    return null;
  }
  return normalize(data as Record<string, unknown>);
}

/** Recent jobs for a user (history list). */
export async function listJobs(userId: string, limit = 20): Promise<SpokespersonJob[]> {
  const supabase = getSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("spokesperson_jobs")
    .select(COLUMNS)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.error("[spokesperson_jobs] listJobs failed:", error.message);
    return [];
  }
  return (data as Record<string, unknown>[]).map((r) => normalize(r)!).filter(Boolean);
}
