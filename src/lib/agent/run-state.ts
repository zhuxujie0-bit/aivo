// agent_runs data-access layer — persists one 智能体模式 (Agent Mode) run so a
// long-running plan→act→observe loop can be resumed across SSE reconnects and
// survive the Vercel 60s function cap (§3.1/§3.2 of the design spec).
//
// Mirrors src/lib/spokesperson-jobs.ts exactly:
//   · getPool() from src/lib/pg.ts — the self-hosted PG pool (NOT Supabase).
//   · Every query parameterised ($1, $2, …); jsonb columns written as ::jsonb-cast
//     JSON.stringify strings.
//   · Fail-soft: every helper returns null/[] (with a server-side log) when the
//     pool is unconfigured (DATABASE_URL unset) OR the query errors, so Agent Mode
//     degrades instead of 500-ing.
//   · pg returns BIGINT/INT columns as strings → coerce numeric reads with Number().
//
// The run is the ONLY state: an append-only steps[] array + a header. The UI
// timeline, replay, and resume all fall out of this for free (Claude-Code agent-
// loop principle, §1.1).

import { getPool } from "@/lib/pg";

// ── Types (design spec §3.2) ─────────────────────────────────────────────────

export type StepStatus = "planned" | "running" | "done" | "failed" | "skipped" | "retrying";

export type RunStatus = "planning" | "running" | "paused" | "stopped" | "done" | "failed";

export interface AgentStep {
  id: string;
  index: number;
  tool: string; // registry name, or "plan" / "evaluate"
  title: string; // human label for the timeline ("生成小红书主图 ×3")
  status: StepStatus;
  input: unknown;
  output?: unknown; // imageUrls / videoUrl / sections
  cost: number; // 算力 actually debited for this step
  critique?: string; // from evaluate (Phase 2)
  score?: number; // judge score 0–1 (Phase 2)
  verdict?: "keep" | "retry"; // judge decision (Phase 2)
  // Async-video bookkeeping: a generate_video step submits to the fal queue and
  // persists the requestId here; the client polls /api/video-status then reports
  // back via /api/agent/run/observe (§3.1). Lets each server request stay short.
  pending?: {
    requestId: string;
    model: string;
    provider?: string;
    chargeRef?: string;
  };
  error?: string;
  startedAt?: string;
  endedAt?: string;
}

export interface RunBudget {
  maxSteps: number; // hard ceiling on tool invocations (default 12)
  maxCredits: number; // loop cannot spend past this (min(estimate×1.5, balance))
  spentCredits: number; // 算力 actually debited so far
  stepCount: number; // tool invocations executed so far
  estimatedCredits?: number; // planner's up-front 算力 estimate (for the resume confirm gate)
}

export interface AgentRun {
  runId: string;
  userId: string;
  goal: string; // raw user goal
  plan: string[]; // planner output, human-readable
  steps: AgentStep[]; // append-only
  status: RunStatus;
  budget: RunBudget;
  stopRequested: boolean;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

// ── Table bootstrap (create-on-use, so the code "uses it on PG" per requirement) ──
//
// The 0010 migration is the record of truth, but we also create the table lazily
// the first time the data layer is hit — matches the project's "never 500 because
// a migration wasn't run yet" posture. Runs once per process.
let _ensured = false;
async function ensureTable(): Promise<void> {
  if (_ensured) return;
  const pool = getPool();
  if (!pool) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS agent_runs (
        id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id        TEXT NOT NULL,
        goal           TEXT NOT NULL,
        status         TEXT NOT NULL DEFAULT 'planning',
        plan           JSONB NOT NULL DEFAULT '[]'::jsonb,
        steps          JSONB NOT NULL DEFAULT '[]'::jsonb,
        budget         JSONB NOT NULL DEFAULT '{}'::jsonb,
        stop_requested BOOLEAN NOT NULL DEFAULT false,
        error          TEXT,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await pool.query(
      `CREATE INDEX IF NOT EXISTS idx_agent_runs_user ON agent_runs (user_id, created_at DESC)`,
    );
    _ensured = true;
  } catch (err) {
    console.error("[agent_runs] ensureTable failed:", String(err));
  }
}

const COLUMNS =
  "id, user_id, goal, status, plan, steps, budget, stop_requested, error, created_at, updated_at";

function normalize(row: Record<string, unknown> | null | undefined): AgentRun | null {
  if (!row) return null;
  const budget = (row.budget as Partial<RunBudget>) ?? {};
  return {
    runId: row.id as string,
    userId: row.user_id as string,
    goal: row.goal as string,
    status: (row.status as RunStatus) ?? "planning",
    plan: (row.plan as string[]) ?? [],
    steps: (row.steps as AgentStep[]) ?? [],
    budget: {
      // pg returns numeric jsonb fields fine, but coerce defensively.
      maxSteps: Number(budget.maxSteps ?? 12),
      maxCredits: Number(budget.maxCredits ?? 0),
      spentCredits: Number(budget.spentCredits ?? 0),
      stepCount: Number(budget.stepCount ?? 0),
      estimatedCredits: Number(budget.estimatedCredits ?? 0),
    },
    stopRequested: Boolean(row.stop_requested),
    error: (row.error as string) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

// ── CRUD ─────────────────────────────────────────────────────────────────────

/** Create a run header in 'planning' status. Returns null if the DB is unavailable. */
export async function createRun(
  userId: string,
  goal: string,
  budget: RunBudget,
): Promise<AgentRun | null> {
  const pool = getPool();
  if (!pool) return null;
  await ensureTable();
  try {
    const { rows } = await pool.query(
      `INSERT INTO agent_runs (user_id, goal, status, budget)
         VALUES ($1, $2, 'planning', $3::jsonb)
       RETURNING ${COLUMNS}`,
      [userId, goal, JSON.stringify(budget)],
    );
    return normalize(rows[0] as Record<string, unknown>);
  } catch (err) {
    console.error("[agent_runs] createRun failed:", String(err));
    return null;
  }
}

/** Read a run (owner-scoped). */
export async function getRun(runId: string, userId: string): Promise<AgentRun | null> {
  const pool = getPool();
  if (!pool) return null;
  await ensureTable();
  try {
    const { rows } = await pool.query(
      `SELECT ${COLUMNS} FROM agent_runs WHERE id = $1 AND user_id = $2`,
      [runId, userId],
    );
    return normalize(rows[0] as Record<string, unknown> | undefined);
  } catch (err) {
    console.error("[agent_runs] getRun failed:", String(err));
    return null;
  }
}

/**
 * Set the human-readable plan + initial planned steps. Status STAYS 'planning':
 * the run is only flipped to 'running' by the loop when it actually starts
 * dispatching (after the 估价/继续 confirm gate clears). Keeping it 'planning'
 * until then is what makes the resume confirm-gate enforceable (a needsConfirm
 * run can't be advanced by a bare {runId} re-POST). Owner-scoped.
 */
export async function setPlan(
  runId: string,
  userId: string,
  plan: string[],
  steps: AgentStep[],
): Promise<AgentRun | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE agent_runs
         SET plan = $1::jsonb, steps = $2::jsonb, status = 'planning', updated_at = now()
       WHERE id = $3 AND user_id = $4
       RETURNING ${COLUMNS}`,
      [JSON.stringify(plan), JSON.stringify(steps), runId, userId],
    );
    return normalize(rows[0] as Record<string, unknown>);
  } catch (err) {
    console.error("[agent_runs] setPlan failed:", String(err));
    return null;
  }
}

/**
 * Overwrite the full steps[] array (the loop reads-modifies-writes the whole
 * append-only array each turn — it's small, and this keeps replay trivial).
 * Owner-scoped. Returns the fresh row or null.
 */
export async function saveSteps(
  runId: string,
  userId: string,
  steps: AgentStep[],
): Promise<AgentRun | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE agent_runs SET steps = $1::jsonb, updated_at = now()
         WHERE id = $2 AND user_id = $3
       RETURNING ${COLUMNS}`,
      [JSON.stringify(steps), runId, userId],
    );
    return normalize(rows[0] as Record<string, unknown>);
  } catch (err) {
    console.error("[agent_runs] saveSteps failed:", String(err));
    return null;
  }
}

/** Patch the budget jsonb (spentCredits / stepCount bumps). Owner-scoped. */
export async function saveBudget(
  runId: string,
  userId: string,
  budget: RunBudget,
): Promise<AgentRun | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE agent_runs SET budget = $1::jsonb, updated_at = now()
         WHERE id = $2 AND user_id = $3
       RETURNING ${COLUMNS}`,
      [JSON.stringify(budget), runId, userId],
    );
    return normalize(rows[0] as Record<string, unknown>);
  } catch (err) {
    console.error("[agent_runs] saveBudget failed:", String(err));
    return null;
  }
}

/** Set run status (+ optional error). Owner-scoped. */
export async function setStatus(
  runId: string,
  userId: string,
  status: RunStatus,
  error?: string | null,
): Promise<AgentRun | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE agent_runs SET status = $1, error = $2, updated_at = now()
         WHERE id = $3 AND user_id = $4
       RETURNING ${COLUMNS}`,
      [status, error ?? null, runId, userId],
    );
    return normalize(rows[0] as Record<string, unknown>);
  } catch (err) {
    console.error("[agent_runs] setStatus failed:", String(err));
    return null;
  }
}

/**
 * Flip the stop flag (the 停止 button → POST /api/agent/run/stop). The loop reads
 * the FRESH row at the top of every turn and halts when this is true (§4.3). We
 * also move status → 'stopped' so a non-streaming reader sees the terminal state.
 * NOT owner-scoped on read here? It IS — runId+userId. Returns the fresh row.
 */
export async function requestStop(runId: string, userId: string): Promise<AgentRun | null> {
  const pool = getPool();
  if (!pool) return null;
  try {
    const { rows } = await pool.query(
      `UPDATE agent_runs
         SET stop_requested = true,
             status = CASE WHEN status IN ('done','failed') THEN status ELSE 'stopped' END,
             updated_at = now()
       WHERE id = $1 AND user_id = $2
       RETURNING ${COLUMNS}`,
      [runId, userId],
    );
    return normalize(rows[0] as Record<string, unknown>);
  } catch (err) {
    console.error("[agent_runs] requestStop failed:", String(err));
    return null;
  }
}

/** Recent runs for a user (history). */
export async function listRuns(userId: string, limit = 20): Promise<AgentRun[]> {
  const pool = getPool();
  if (!pool) return [];
  await ensureTable();
  try {
    const { rows } = await pool.query(
      `SELECT ${COLUMNS} FROM agent_runs
         WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [userId, limit],
    );
    return rows.map((r) => normalize(r as Record<string, unknown>)!).filter(Boolean);
  } catch (err) {
    console.error("[agent_runs] listRuns failed:", String(err));
    return [];
  }
}
