// Agent Mode loop controller (design spec §3 / §4 / §6 — Plan-and-Execute MVP).
//
// The canonical agent loop, server-side: plan → (for each step) debit → dispatch
// → observe → append → check stop/caps → repeat (§1.1). One turn at a time; the
// next tool never starts until the current one's results return.
//
// This module is transport-agnostic: it's an async generator of StepEvents. The
// SSE route (/api/agent/run) wraps each yielded event as `data: {...}\n\n`. The
// run's persisted steps[] (run-state.ts, on PG) is the single source of truth, so
// a reconnect can replay and resume from the last incomplete step.
//
// Safety (§4), all enforced SERVER-SIDE — the model never controls a cap:
//   · debit-before-invoke via credit-guard (chargeForGeneration), refund on a tool
//     that produced no asset.
//   · hard caps checked at the TOP of every turn: maxSteps, maxCredits, wall-clock.
//   · stop flag (run.stopRequested) re-read fresh from PG each turn → graceful halt.
//   · maxRetriesPerStep = 1 in MVP: one blind retry on a HARD error only (no LLM
//     judge — that's Phase 2). A step that returns ≥1 url is "good" (heuristic eval).

import { randomUUID } from "crypto";
import { chargeForGeneration, GuardInsufficient } from "@/lib/credit-guard";
import { getTool, type ToolContext } from "@/lib/agent/tools";
import {
  getRun,
  saveSteps,
  saveBudget,
  setStatus,
  type AgentRun,
  type AgentStep,
  type RunBudget,
} from "@/lib/agent/run-state";
import type { PlannedStep } from "@/lib/agent/planner";

// ── Caps (design spec §4.2) ──────────────────────────────────────────────────
export const MAX_STEPS_DEFAULT = 12;
export const MAX_RETRIES_PER_STEP = 1; // MVP: 1 blind retry on hard error
export const WALL_CLOCK_MS = 5 * 60 * 1000; // 5 min overall timeout

// ── StepEvents the loop yields (mirrors the SSE contract, design spec §3.3) ───
export type StepEvent =
  | { event: "run_started"; runId: string; goal: string }
  | { event: "planning" }
  | { event: "plan"; plan: string[]; estimatedCredits: number; balance: number; needsConfirm: boolean }
  | { event: "step_started"; id: string; index: number; tool: string; title: string }
  | { event: "step_progress"; id: string; elapsed?: number; note?: string; sectionIndex?: number; sectionTitle?: string }
  | { event: "asset"; stepId: string; kind: "image" | "video" | "detail"; url?: string; urls?: string[]; meta?: Record<string, unknown> }
  | { event: "step_done"; id: string; cost: number }
  | { event: "step_retry"; id: string; reason: string }
  | { event: "budget"; spentCredits: number; stepCount: number; remaining: number }
  // A video step submitted to the queue → run pauses for the client to poll.
  | { event: "paused"; reason: string; stepId?: string; pending?: { requestId: string; model: string } }
  | { event: "stopped"; reason: string }
  | { event: "done"; summary: string; totalCredits: number; assets: Array<{ kind: string; url: string }> }
  | { event: "error"; message: string; stepId?: string };

// ── Helpers ──────────────────────────────────────────────────────────────────

const nowISO = () => new Date().toISOString();
const newStepId = () => `${Date.now()}-${randomUUID().slice(0, 8)}`;

/** Build the initial planned AgentStep[] from the planner's PlannedStep[]. */
export function buildSteps(planned: PlannedStep[]): AgentStep[] {
  return planned.map((p, i) => ({
    id: newStepId(),
    index: i,
    tool: p.tool,
    title: p.title,
    status: "planned" as const,
    input: p.input,
    cost: 0,
  }));
}

/** Sum of estimated 算力 for the billable steps in a plan (for the estimate banner). */
export function estimatePlanCost(planned: PlannedStep[], ctx: ToolContext): number {
  let total = 0;
  for (const p of planned) {
    const tool = getTool(p.tool);
    if (!tool || !tool.billable) continue;
    total += tool.estimateCost(p.input, ctx);
  }
  return total;
}

// The success-shape of a tool invocation: every asset url it emitted plus its
// terminal `result.output`. Built incrementally as the loop streams the tool's
// events live (see the for-await over tool.invoke below).
interface ToolOutcome {
  urls: string[]; // every image/detail/video url produced (heuristic eval: ≥1 = good)
  output: unknown; // the tool's terminal `result.output`
  pending?: { requestId: string; model: string; provider?: string }; // async-video submit
}

// ── The loop ─────────────────────────────────────────────────────────────────

export interface LoopArgs {
  runId: string;
  userId: string | null; // null = degraded (no DB / no auth) → no real debit
  toolCtx: ToolContext;
  /** AbortSignal from the client SSE request — when it aborts (client navigates
   * away / closes the stream) the loop stops starting NEW tools and closes out,
   * so no orphaned compute keeps running and no NEW charge happens (disconnect fix). */
  signal?: AbortSignal;
  /** True iff the caller passed confirmed:true on the resume POST. A run left in
   * 'planning' (estimate > balance, awaiting the 继续/取消 gate) only advances when
   * this is set — re-POSTing {runId} alone can't bypass the cost gate (confirm fix). */
  confirmed?: boolean;
}

/**
 * Resume-and-run. Reads the persisted run, then executes from the first non-
 * terminal step. Yields StepEvents. Designed to be called on the initial run AND
 * on every ?runId= reconnect — it picks up wherever steps[] left off.
 */
export async function* runLoop(args: LoopArgs): AsyncGenerator<StepEvent> {
  const { runId, userId, toolCtx, signal, confirmed } = args;

  let run = await getRun(runId, userId ?? "");
  if (!run) {
    yield { event: "error", message: "运行不存在或已过期" };
    return;
  }

  // Wall-clock cap is measured from the run's ORIGINAL creation, not this entry —
  // so the 5-min overall cap still bounds the run across reconnects/resumes
  // (wall-clock fix). createdAt is persisted; fall back to now() only if missing.
  const runStartMs = new Date(run.createdAt).getTime();
  const startedAt = Number.isFinite(runStartMs) ? runStartMs : Date.now();

  // Replay header so a reconnecting client can rebuild the timeline.
  yield { event: "run_started", runId: run.runId, goal: run.goal };

  // If the run already terminated, surface that and stop.
  if (run.status === "done" || run.status === "failed" || run.status === "stopped") {
    yield terminalEvent(run);
    return;
  }

  // ── Confirm gate on resume (confirm fix). A run is parked in 'planning' until
  // it's actually dispatched (setPlan no longer auto-flips to 'running'). A run
  // whose estimate exceeded the affordable cap NEEDS the 继续/取消 confirmation —
  // derivable purely from the persisted budget: maxCredits = min(ceil(est×1.5),
  // balance), so maxCredits < estimate IFF balance < estimate IFF confirm needed.
  // Such a run only advances when this resume explicitly passed confirmed:true;
  // re-POSTing {runId} without confirmation re-shows the gate instead of dispatching.
  if (run.status === "planning") {
    const estimate = run.budget.estimatedCredits ?? 0;
    const needsConfirm = estimate > run.budget.maxCredits;
    if (needsConfirm && !confirmed) {
      yield {
        event: "plan",
        plan: run.plan,
        estimatedCredits: estimate,
        balance: run.budget.maxCredits, // = the affordable cap (≈ balance) when gated
        needsConfirm: true,
      };
      return;
    }
    // Confirmed (or affordable) → this run is now live; flip planning → running.
    const r = await setStatus(runId, userId ?? "", "running", null);
    if (r) run = r;
  }

  // If a paused (awaiting-video) step is the next thing, re-announce the pause so
  // the client resumes polling, then return — the loop continues after /observe.
  const firstPending = run.steps.find((s) => s.status === "running" && s.pending);
  if (firstPending?.pending) {
    yield {
      event: "paused",
      reason: "video_polling",
      stepId: firstPending.id,
      pending: { requestId: firstPending.pending.requestId, model: firstPending.pending.model },
    };
    return;
  }

  let steps = run.steps.map((s) => ({ ...s }));
  // ── Budget recompute (budget fix). Derive spentCredits / stepCount from the
  // persisted steps[] — the single source of truth — instead of trusting the
  // separately-stored budget blob, which double-counts on resume and drifts vs
  // the failed-branch / /observe. Caps (maxSteps/maxCredits) come from the blob.
  const budget: RunBudget = {
    maxSteps: run.budget.maxSteps,
    maxCredits: run.budget.maxCredits,
    spentCredits: run.steps.reduce((sum, s) => sum + (s.status === "done" || (s.status === "running" && s.pending) ? s.cost : 0), 0),
    stepCount: run.steps.filter((s) => s.status === "done" || s.status === "failed" || (s.status === "running" && s.pending)).length,
  };

  // Walk steps in order, skipping already-completed ones (resume).
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    if (step.status === "done" || step.status === "skipped") continue;

    // ── Client-disconnect guard (disconnect fix). If the SSE request aborted
    // (client navigated away / closed the stream), halt BEFORE starting the next
    // tool: no NEW tool dispatch and no NEW charge happen past this point, so no
    // orphaned compute keeps debiting. We do NOT persist a terminal status here —
    // the run stays resumable, and a later ?runId= reconnect picks up from the last
    // incomplete step (this is the normal Vercel-60s survival path).
    if (signal?.aborted) return;

    // ── Top-of-turn cap + stop checks (§4.2 / §4.3) — re-read FRESH run for stop.
    const fresh = await getRun(runId, userId ?? "");
    if (fresh) run = fresh;
    // Explicit 停止 (stopRequested) → terminal stop: persist + surface.
    if (run.stopRequested || run.status === "stopped") {
      await setStatus(runId, userId ?? "", "stopped", null);
      yield { event: "stopped", reason: "user_stop" };
      return;
    }
    if (budget.stepCount >= budget.maxSteps) {
      await setStatus(runId, userId ?? "", "stopped", "max_steps");
      yield { event: "stopped", reason: "max_steps" };
      return;
    }
    if (Date.now() - startedAt > WALL_CLOCK_MS) {
      await setStatus(runId, userId ?? "", "stopped", "wall_clock");
      yield { event: "stopped", reason: "wall_clock" };
      return;
    }

    const tool = getTool(step.tool);
    if (!tool) {
      step.status = "skipped";
      step.error = `unknown tool: ${step.tool}`;
      steps = persistStepLocal(steps, step);
      await saveSteps(runId, userId ?? "", steps);
      continue;
    }

    // Auto-fill dependencies (linear plan): a generate_* step inherits the prompt
    // from the most recent expand_prompt output, and reuses the most recent image
    // as a reference when its imageUrl is blank (design spec Goal A/C wiring).
    const input = resolveStepInput(step, steps);

    // ── Pre-flight 算力 cap: a billable step must not push spent past maxCredits.
    const estCost = tool.billable ? tool.estimateCost(input, toolCtx) : 0;
    if (tool.billable && budget.spentCredits + estCost > budget.maxCredits) {
      await setStatus(runId, userId ?? "", "stopped", "max_credits");
      yield { event: "stopped", reason: "max_credits" };
      return;
    }

    step.status = "running";
    step.startedAt = nowISO();
    step.input = input;
    steps = persistStepLocal(steps, step);
    await saveSteps(runId, userId ?? "", steps);
    yield { event: "step_started", id: step.id, index: step.index, tool: step.tool, title: step.title };

    // ── Execute with debit-before-invoke + refund-on-no-asset, 1 retry on error.
    let attempt = 0;
    let outcome: ToolOutcome | null = null;
    let lastError = "";
    while (attempt <= MAX_RETRIES_PER_STEP) {
      // Debit before invoking a billable tool (§4.1). Degraded (no userId / no DB)
      // → charge handle is a no-op, generation still runs (dev/unauthed parity).
      let chargeRef = "";
      let charged = false;
      let refund: () => Promise<void> = async () => {};
      if (tool.billable && estCost > 0) {
        chargeRef = `agent:${runId}:${step.id}:${attempt}`;
        try {
          const handle = await chargeForGeneration(userId, estCost, `agent:${step.tool}`, chargeRef);
          charged = handle.charged;
          refund = handle.refund;
        } catch (e) {
          if (e instanceof GuardInsufficient) {
            // Mid-run balance gate (§4.1): pause, let the user top up & resume.
            await setStatus(runId, userId ?? "", "paused", "insufficient_credits");
            yield { event: "paused", reason: "insufficient_credits", stepId: step.id };
            // Roll the step back to planned so a resume re-attempts it.
            step.status = "planned";
            steps = persistStepLocal(steps, step);
            await saveSteps(runId, userId ?? "", steps);
            return;
          }
          throw e;
        }
      }

      try {
        // Stream the tool generator LIVE: re-emit each ToolEvent as the run's own
        // SSE event AS IT ARRIVES — per-second ticks and per-section detail assets
        // surface immediately, not in one burst at the end (live-progress fix).
        const urls: string[] = [];
        let output: unknown = null;
        let pending: { requestId: string; model: string; provider?: string; chargeRef?: string } | undefined;
        for await (const ev of tool.invoke(input, toolCtx)) {
          if (ev.type === "progress") {
            yield {
              event: "step_progress",
              id: step.id,
              elapsed: ev.elapsed,
              note: ev.note,
              sectionIndex: ev.sectionIndex,
              sectionTitle: ev.sectionTitle,
            };
          } else if (ev.type === "asset") {
            if (ev.url) urls.push(ev.url);
            if (ev.urls) urls.push(...ev.urls);
            yield { event: "asset", stepId: step.id, kind: ev.kind, url: ev.url, urls: ev.urls, meta: ev.meta };
          } else if (ev.type === "pending") {
            pending = { requestId: ev.requestId, model: ev.model, provider: ev.provider, chargeRef };
          } else if (ev.type === "result") {
            output = ev.output;
          }
        }
        const drained = { urls, output, pending };

        // ── Async-video branch: tool submitted to the queue, no asset yet.
        if (drained.pending) {
          step.pending = drained.pending;
          step.cost = charged ? estCost : 0; // already debited on submit; refunded on poll-failure via /observe
          // Bill the submit now (matches the routes, which charge before submit).
          budget.spentCredits += step.cost;
          budget.stepCount += 1;
          steps = persistStepLocal(steps, step); // status stays "running" (awaiting poll)
          await saveSteps(runId, userId ?? "", steps);
          await saveBudget(runId, userId ?? "", budget);
          yield {
            event: "paused",
            reason: "video_polling",
            stepId: step.id,
            pending: { requestId: drained.pending.requestId, model: drained.pending.model },
          };
          // Loop yields control to the client (poll → /observe → re-run). Stop here.
          return;
        }

        // ── Heuristic eval (MVP, §4.4): did the tool produce ≥1 url?
        if (drained.urls.length > 0) {
          outcome = drained;
          step.cost = charged ? estCost : 0;
          break; // success
        }

        // No asset → no charge (§4.1). Refund, then retry once on hard "no asset".
        await refund();
        lastError = "no_asset";
        attempt++;
        if (attempt <= MAX_RETRIES_PER_STEP) {
          yield { event: "step_retry", id: step.id, reason: "未产出结果，正在重试" };
          step.status = "retrying";
          steps = persistStepLocal(steps, step);
          await saveSteps(runId, userId ?? "", steps);
          continue;
        }
      } catch (err) {
        await refund(); // never charge for a failed gen (§4.1)
        lastError = String(err);
        attempt++;
        if (attempt <= MAX_RETRIES_PER_STEP) {
          yield { event: "step_retry", id: step.id, reason: "执行出错，正在重试" };
          step.status = "retrying";
          steps = persistStepLocal(steps, step);
          await saveSteps(runId, userId ?? "", steps);
          continue;
        }
      }
    }

    // ── Record terminal step state.
    if (outcome) {
      step.status = "done";
      step.output = outcome.output;
      step.endedAt = nowISO();
      budget.spentCredits += step.cost;
      budget.stepCount += 1;
      steps = persistStepLocal(steps, step);
      await saveSteps(runId, userId ?? "", steps);
      await saveBudget(runId, userId ?? "", budget);
      yield { event: "step_done", id: step.id, cost: step.cost };
      yield {
        event: "budget",
        spentCredits: budget.spentCredits,
        stepCount: budget.stepCount,
        remaining: Math.max(0, budget.maxCredits - budget.spentCredits),
      };
    } else {
      // Failed after retries → mark failed, but CONTINUE the run past a non-critical
      // step (§7 partial-failure tolerance). Only planner/auth/budget halt the run.
      step.status = "failed";
      step.error = lastError || "failed";
      step.endedAt = nowISO();
      budget.stepCount += 1;
      steps = persistStepLocal(steps, step);
      await saveSteps(runId, userId ?? "", steps);
      yield { event: "error", message: friendlyError(lastError), stepId: step.id };
    }
  }

  // ── All steps walked → run complete.
  await setStatus(runId, userId ?? "", "done", null);
  const assets = collectAssets(steps);
  yield {
    event: "done",
    summary: `已完成 ${steps.filter((s) => s.status === "done").length} 个步骤，产出 ${assets.length} 个素材`,
    totalCredits: budget.spentCredits,
    assets,
  };
}

// ── Internal helpers ─────────────────────────────────────────────────────────

/** Replace a step in the array by id (immutably). */
function persistStepLocal(steps: AgentStep[], step: AgentStep): AgentStep[] {
  return steps.map((s) => (s.id === step.id ? { ...step } : s));
}

/**
 * Linear-plan dependency wiring (design spec §2.1):
 *  - a generate_* step with a blank/absent prompt inherits the expandedPrompt from
 *    the most recent completed expand_prompt step before it;
 *  - a generate_* step with a blank/absent imageUrl reuses the first image url from
 *    the most recent completed generate_image step before it (video reuses hero).
 */
function resolveStepInput(step: AgentStep, steps: AgentStep[]): Record<string, unknown> {
  const input: Record<string, unknown> = { ...(step.input as Record<string, unknown>) };
  const idx = steps.findIndex((s) => s.id === step.id);
  const before = steps.slice(0, idx);

  const isGen =
    step.tool === "generate_image" || step.tool === "generate_video" || step.tool === "generate_detail_page";
  if (!isGen) return input;

  // Inherit prompt from the nearest prior expand_prompt.
  const promptBlank = typeof input.prompt !== "string" || !(input.prompt as string).trim();
  const descBlank = typeof input.productDesc !== "string" || !(input.productDesc as string).trim();
  if (promptBlank || descBlank) {
    for (let i = before.length - 1; i >= 0; i--) {
      const s = before[i];
      if (s.tool === "expand_prompt" && s.status === "done") {
        const out = s.output as { expandedPrompt?: string } | undefined;
        if (out?.expandedPrompt) {
          if (promptBlank) input.prompt = out.expandedPrompt;
          if (descBlank && step.tool === "generate_detail_page") input.productDesc = out.expandedPrompt;
        }
        break;
      }
    }
  }

  // Reuse the most recent generated image as a reference when imageUrl is blank.
  const imgBlank = typeof input.imageUrl !== "string" || !(input.imageUrl as string).trim();
  if (imgBlank && (step.tool === "generate_video" || step.tool === "generate_image")) {
    for (let i = before.length - 1; i >= 0; i--) {
      const s = before[i];
      if (s.tool === "generate_image" && s.status === "done") {
        const out = s.output as { imageUrls?: string[] } | undefined;
        const first = out?.imageUrls?.[0];
        if (first && step.tool === "generate_video") {
          input.imageUrl = first; // video reuses the hero image
        }
        break;
      }
    }
  }
  return input;
}

/** Gather every asset url across completed steps (for the done summary). */
function collectAssets(steps: AgentStep[]): Array<{ kind: string; url: string }> {
  const out: Array<{ kind: string; url: string }> = [];
  for (const s of steps) {
    if (s.status !== "done" || !s.output) continue;
    const o = s.output as { imageUrls?: string[]; videoUrl?: string; sections?: Array<{ url: string }> };
    if (o.imageUrls) o.imageUrls.forEach((u) => out.push({ kind: "image", url: u }));
    if (o.sections) o.sections.forEach((sec) => out.push({ kind: "detail", url: sec.url }));
    if (o.videoUrl) out.push({ kind: "video", url: o.videoUrl });
  }
  return out;
}

/** Map a terminated run to its closing SSE event (for reconnect replay). */
function terminalEvent(run: AgentRun): StepEvent {
  if (run.status === "stopped") return { event: "stopped", reason: run.error || "stopped" };
  if (run.status === "failed") return { event: "error", message: run.error || "运行失败" };
  const assets = collectAssets(run.steps);
  return {
    event: "done",
    summary: `已完成 ${run.steps.filter((s) => s.status === "done").length} 个步骤`,
    totalCredits: run.budget.spentCredits,
    assets,
  };
}

function friendlyError(msg: string): string {
  if (/content_policy|safety|violat/i.test(msg)) return "内容不符合生成规范，已跳过该步骤";
  if (/timeout|network/i.test(msg)) return "网络超时，已跳过该步骤";
  if (/no_asset/i.test(msg)) return "该步骤未产出结果，已跳过";
  return "该步骤执行失败，已跳过";
}
