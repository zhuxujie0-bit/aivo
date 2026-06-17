// POST /api/agent/run — the Agent Mode loop, streamed over a single long-lived
// SSE connection (design spec §3.1). Same SSE machinery as /api/generate-detail-page.
//
// Two phases, both over SSE:
//   1. PLAN (new run): body { goal, confirmed? }. Runs the planner (GPT-5.4),
//      creates the run row, emits `plan` with the 算力 estimate. If the estimate
//      exceeds the user's balance AND confirmed!==true, emits plan{needsConfirm:true}
//      and stops — the client shows a 继续/取消 gate and re-POSTs with confirmed:true
//      (+ the runId) to proceed (design spec §4 estimate gate).
//   2. RUN / RESUME: with ?runId= (or after confirm), streams the loop's StepEvents.
//      Resumable: on reconnect it replays steps[] from PG and continues from the
//      last incomplete step, surviving the Vercel 60s cap.
//
// Auth: /api/agent/* is guarded by src/proxy.ts (PROTECTED_PREFIXES). Credit debits
// + hard caps are enforced server-side inside the loop — the model never controls them.

import { NextRequest } from "next/server";
import { resolveUserId } from "@/lib/credit-guard";
import { getUserBalance } from "@/lib/credits";
import { runPlanner, type PlannerContext } from "@/lib/agent/planner";
import {
  runLoop,
  buildSteps,
  estimatePlanCost,
  MAX_STEPS_DEFAULT,
  type StepEvent,
} from "@/lib/agent/loop";
import {
  createRun,
  setPlan,
  getRun,
  type RunBudget,
} from "@/lib/agent/run-state";
import type { ToolContext } from "@/lib/agent/tools";

export const maxDuration = 300;

const SSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

function sse(data: object): string {
  return `data: ${JSON.stringify(data)}\n\n`;
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return new Response(sse({ event: "error", message: "Invalid request body" }), {
      status: 400,
      headers: SSE_HEADERS,
    });
  }

  const userId = resolveUserId(req);
  const { searchParams } = new URL(req.url);
  const resumeRunId = searchParams.get("runId") || (typeof body.runId === "string" ? body.runId : null);

  const toolCtx: ToolContext = {
    imageQuality:
      body.imageQuality === "high" || body.imageQuality === "low"
        ? (body.imageQuality as "high" | "low")
        : "medium",
    ecomType: body.ecomType === "domestic" ? "domestic" : "international",
    outputLanguage: typeof body.outputLanguage === "string" ? body.outputLanguage : "中文",
    referenceImageUrl: typeof body.referenceImageUrl === "string" ? body.referenceImageUrl : undefined,
  };

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: object) => {
        try {
          controller.enqueue(encoder.encode(sse(data)));
        } catch {
          /* closed */
        }
      };
      const pump = async (events: AsyncGenerator<StepEvent>) => {
        for await (const ev of events) send(ev);
      };

      try {
        // ── RESUME / RUN an existing run (after confirm, or on reconnect) ──────
        if (resumeRunId) {
          await pump(runLoop({ runId: resumeRunId, userId, toolCtx }));
          controller.close();
          return;
        }

        // ── NEW RUN: plan first ───────────────────────────────────────────────
        const goal = typeof body.goal === "string" ? body.goal.trim() : "";
        if (!goal) {
          send({ event: "error", message: "请描述你想要智能体完成的目标" });
          controller.close();
          return;
        }

        send({ event: "planning" });

        const plannerCtx: PlannerContext = {
          goal,
          ecomType: toolCtx.ecomType,
          outputLanguage: toolCtx.outputLanguage,
          hasReferenceImage: !!toolCtx.referenceImageUrl,
          platformHint: typeof body.platformHint === "string" ? body.platformHint : undefined,
          deliverableHint: typeof body.deliverableHint === "string" ? body.deliverableHint : undefined,
        };

        let planResult;
        try {
          planResult = await runPlanner(plannerCtx);
        } catch (err) {
          send({ event: "error", message: String(err instanceof Error ? err.message : err) });
          controller.close();
          return;
        }

        const estimate = estimatePlanCost(planResult.steps, toolCtx);
        const balance = userId ? await getUserBalance(userId).catch(() => 0) : 0;

        // Hard cap = min(estimate × 1.5, balance) — the loop can't spend past this
        // (design spec §4.2). When degraded (no userId/DB), fall back to estimate×1.5.
        const maxCredits = userId
          ? Math.max(estimate, Math.min(Math.ceil(estimate * 1.5), balance))
          : Math.ceil(estimate * 1.5);

        const budget: RunBudget = {
          maxSteps: MAX_STEPS_DEFAULT,
          maxCredits,
          spentCredits: 0,
          stepCount: 0,
        };

        const run = await createRun(userId ?? "anon", goal, budget);
        if (!run) {
          send({ event: "error", message: "无法创建运行（数据库未配置）" });
          controller.close();
          return;
        }
        const steps = buildSteps(planResult.steps);
        await setPlan(run.runId, userId ?? "anon", planResult.plan, steps);

        // Estimate gate: pause for 继续/取消 when the plan would cost more than the
        // user has (and they haven't already confirmed) — §4 cost-blowup mitigation.
        const needsConfirm = !!userId && estimate > balance && body.confirmed !== true;

        send({
          event: "run_started",
          runId: run.runId,
          goal,
        });
        send({
          event: "plan",
          plan: planResult.plan,
          estimatedCredits: estimate,
          maxCredits,
          balance,
          needsConfirm,
        });

        if (needsConfirm) {
          // Client renders the gate; on 继续 it re-POSTs { runId, confirmed:true }.
          controller.close();
          return;
        }

        // Confirmed (or affordable) → run the loop right away.
        await pump(runLoop({ runId: run.runId, userId, toolCtx }));
        controller.close();
      } catch (err) {
        send({ event: "error", message: String(err instanceof Error ? err.message : err) });
        controller.close();
      }
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}

// GET ?runId= — lightweight status/replay fetch (non-streaming) for debugging /
// the client to rehydrate a run header without opening the loop stream.
export async function GET(req: NextRequest) {
  const userId = resolveUserId(req);
  const { searchParams } = new URL(req.url);
  const runId = searchParams.get("runId");
  if (!runId) {
    return new Response(JSON.stringify({ error: "missing runId" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
  const run = await getRun(runId, userId ?? "anon");
  if (!run) {
    return new Response(JSON.stringify({ error: "not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }
  return new Response(JSON.stringify(run), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}
