// POST /api/agent/run/observe — records an externally-polled result back into a
// run's steps[] (design spec §3.1 / §6). Video tools submit to the fal queue and
// return a requestId; the CLIENT polls /api/video-status (today's behavior), then
// reports the outcome here so the loop can continue. This keeps each server request
// short and survives the Vercel 60s cap.
//
// Body:
//   { runId, stepId, videoUrl }      → success: write videoUrl onto the step, done.
//   { runId, stepId, failed: true }  → failure: refund the video 算力, mark failed.
//
// After calling this, the client re-opens GET/POST /api/agent/run?runId=… to resume
// streaming the remaining steps.
//
// Auth: covered by /api/agent under src/proxy.ts PROTECTED_PREFIXES.

import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/credit-guard";
import { refundCredits } from "@/lib/credits";
import { getRun, saveSteps, saveBudget, setStatus } from "@/lib/agent/run-state";

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const runId = typeof body.runId === "string" ? body.runId : "";
  const stepId = typeof body.stepId === "string" ? body.stepId : "";
  const videoUrl = typeof body.videoUrl === "string" ? body.videoUrl : "";
  const failed = body.failed === true;
  if (!runId || !stepId) {
    return NextResponse.json({ error: "missing runId/stepId" }, { status: 400 });
  }

  const userId = resolveUserId(req);
  const run = await getRun(runId, userId ?? "anon");
  if (!run) return NextResponse.json({ error: "run not found" }, { status: 404 });

  const steps = run.steps.map((s) => ({ ...s }));
  const step = steps.find((s) => s.id === stepId);
  if (!step) return NextResponse.json({ error: "step not found" }, { status: 404 });

  // Idempotent: if already terminal, just echo back.
  if (step.status === "done" || step.status === "failed") {
    return NextResponse.json({ ok: true, status: step.status });
  }

  if (failed || !videoUrl) {
    // Poll failed / timed out → refund the 算力 charged at submit, mark failed.
    // The run CONTINUES past this non-critical step (§7 partial-failure tolerance).
    if (userId && step.cost > 0) {
      await refundCredits(
        userId,
        step.cost,
        "refund:agent:generate_video",
        `refund:agent:${runId}:${stepId}`,
      ).catch(() => null);
    }
    const budget = { ...run.budget, spentCredits: Math.max(0, run.budget.spentCredits - step.cost) };
    step.status = "failed";
    step.error = "video_failed";
    step.cost = 0;
    step.pending = undefined;
    step.endedAt = new Date().toISOString();
    await saveSteps(runId, userId ?? "anon", steps);
    await saveBudget(runId, userId ?? "anon", budget);
    return NextResponse.json({ ok: true, status: "failed" });
  }

  // Success → write the videoUrl onto the step, mark done. 算力 was already debited
  // at submit (recorded in step.cost / budget.spentCredits), so no further charge.
  step.status = "done";
  step.output = { videoUrl };
  step.pending = undefined;
  step.endedAt = new Date().toISOString();
  await saveSteps(runId, userId ?? "anon", steps);

  // If this was the last non-terminal step, mark the run done so a non-streaming
  // reader sees completion even if the client doesn't re-open the loop stream.
  const anyPending = steps.some(
    (s) => s.status === "planned" || s.status === "running" || s.status === "retrying",
  );
  if (!anyPending && run.status !== "stopped") {
    await setStatus(runId, userId ?? "anon", "done", null);
  }

  return NextResponse.json({ ok: true, status: "done", videoUrl });
}
