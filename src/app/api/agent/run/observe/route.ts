// POST /api/agent/run/observe — settles an async (video) step back into a run's
// steps[] (design spec §3.1 / §6). Video tools submit to a queue and return a
// requestId; the CLIENT polls /api/video-status for UX, then calls this to advance
// the loop. Keeps each server request short and survives the Vercel 60s cap.
//
// SECURITY (free-video-exploit fix): this endpoint does NOT trust any client-
// asserted videoUrl / failed flag. It re-fetches the result ITSELF from the
// provider using the requestId persisted on the step (the SAME verification path
// /api/video-status uses — fal.queue.status/result, or getArkTask for Ark), and
// settles strictly on the PROVIDER's answer:
//   · provider COMPLETED + url → step done with the REAL url (no client url used)
//   · provider FAILED          → refund the video 算力, mark failed
//   · provider still running    → leave the step pending, tell the client to poll again
//
// Body: { runId, stepId }  (videoUrl/failed in the body are ignored — server verifies)
//
// Auth: covered by /api/agent under src/proxy.ts PROTECTED_PREFIXES; also gated
// here on a resolved userId so the owner-scoped run read/write keys line up.

import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { resolveUserId } from "@/lib/credit-guard";
import { refundEffectiveCredits } from "@/lib/enterprise-credits";
import { getArkTask } from "@/lib/ark-video";
import { getRun, saveSteps, saveBudget, setStatus } from "@/lib/agent/run-state";

export const maxDuration = 30;

fal.config({ credentials: process.env.FAL_KEY });

type Settlement =
  | { status: "COMPLETED"; videoUrl: string }
  | { status: "FAILED"; error: string }
  | { status: "IN_PROGRESS" };

/**
 * Re-fetch the real outcome of a submitted video task from its provider — the
 * authoritative source. Mirrors /api/video-status: Ark when provider==='ark' or
 * the model id has no "/" (the Ark model doubao-… has none); fal otherwise.
 */
async function verifyVideo(requestId: string, model: string, provider?: string): Promise<Settlement> {
  const isArk = provider === "ark" || (!!model && !model.includes("/"));
  if (isArk) {
    const r = await getArkTask(requestId);
    if (r.status === "COMPLETED") {
      if (!r.videoUrl) return { status: "FAILED", error: r.error || "Video completed but no URL found" };
      return { status: "COMPLETED", videoUrl: r.videoUrl };
    }
    if (r.status === "FAILED") return { status: "FAILED", error: r.error || "Video generation failed" };
    return { status: "IN_PROGRESS" };
  }

  const status = (await fal.queue.status(model, { requestId, logs: false })) as {
    status: string;
    error?: string;
  };
  if (status.status === "COMPLETED") {
    const result = (await fal.queue.result(model, { requestId })) as {
      data: { video?: { url: string }; videos?: Array<{ url: string }> };
    };
    const videoUrl = result?.data?.video?.url || result?.data?.videos?.[0]?.url;
    if (!videoUrl) return { status: "FAILED", error: "Video completed but no URL found" };
    return { status: "COMPLETED", videoUrl };
  }
  if (status.status === "FAILED") {
    return { status: "FAILED", error: status.error || "Video generation failed" };
  }
  return { status: "IN_PROGRESS" };
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const runId = typeof body.runId === "string" ? body.runId : "";
  const stepId = typeof body.stepId === "string" ? body.stepId : "";
  if (!runId || !stepId) {
    return NextResponse.json({ error: "missing runId/stepId" }, { status: 400 });
  }

  const userId = resolveUserId(req);
  if (!userId) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const run = await getRun(runId, userId);
  if (!run) return NextResponse.json({ error: "run not found" }, { status: 404 });

  const steps = run.steps.map((s) => ({ ...s }));
  const step = steps.find((s) => s.id === stepId);
  if (!step) return NextResponse.json({ error: "step not found" }, { status: 404 });

  // Idempotent: if already terminal, just echo back.
  if (step.status === "done" || step.status === "failed") {
    return NextResponse.json({ ok: true, status: step.status });
  }

  // The step MUST carry the persisted submit handle — we verify against that, never
  // against the request body. No pending handle → nothing to verify; refuse.
  const pending = step.pending;
  if (!pending?.requestId || !pending.model) {
    return NextResponse.json({ error: "step has no pending video task" }, { status: 409 });
  }

  let outcome: Settlement;
  try {
    outcome = await verifyVideo(pending.requestId, pending.model, pending.provider);
  } catch (err) {
    // Couldn't reach the provider — don't settle (don't refund, don't complete).
    // Leave the step pending so the client can retry /observe. (No charge change.)
    console.error("[agent/observe] verify failed:", String(err));
    return NextResponse.json({ status: "IN_PROGRESS", retry: true }, { status: 200 });
  }

  // ── Still running per the provider → keep the step pending, ask client to poll.
  if (outcome.status === "IN_PROGRESS") {
    return NextResponse.json({ status: "IN_PROGRESS" });
  }

  // ── Provider says FAILED → refund the 算力 charged at submit, mark failed. Run
  // CONTINUES past this non-critical step (§7 partial-failure tolerance).
  if (outcome.status === "FAILED") {
    if (step.cost > 0) {
      const chargeRef = pending.chargeRef || `agent:${runId}:${stepId}:0`;
      await refundEffectiveCredits(
        userId,
        step.cost,
        "refund:agent:generate_video",
        `refund:agent:${runId}:${stepId}`,
        chargeRef,
      ).catch(() => null);
    }
    const budget = { ...run.budget, spentCredits: Math.max(0, run.budget.spentCredits - step.cost) };
    step.status = "failed";
    step.error = "video_failed";
    step.cost = 0;
    step.pending = undefined;
    step.endedAt = new Date().toISOString();
    await saveSteps(runId, userId, steps);
    await saveBudget(runId, userId, budget);
    return NextResponse.json({ ok: true, status: "failed" });
  }

  // ── Provider says COMPLETED → write the REAL provider url (NOT a client-supplied
  // one), mark done. 算力 was already debited at submit, so no further charge.
  step.status = "done";
  step.output = { videoUrl: outcome.videoUrl };
  step.pending = undefined;
  step.endedAt = new Date().toISOString();
  await saveSteps(runId, userId, steps);

  // If this was the last non-terminal step, mark the run done so a non-streaming
  // reader sees completion even if the client doesn't re-open the loop stream.
  const anyPending = steps.some(
    (s) => s.status === "planned" || s.status === "running" || s.status === "retrying",
  );
  if (!anyPending && run.status !== "stopped") {
    await setStatus(runId, userId, "done", null);
  }

  return NextResponse.json({ ok: true, status: "done", videoUrl: outcome.videoUrl });
}
