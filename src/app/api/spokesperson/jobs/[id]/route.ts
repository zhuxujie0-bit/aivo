import { NextRequest, NextResponse } from "next/server";
import { getJob, patchJob, type JobPatch } from "@/lib/spokesperson-jobs";
import { safeErrorResponse } from "@/lib/client-error";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";

export const maxDuration = 30;

function sanitizeClientJobPatch(raw: JobPatch): JobPatch {
  const inputKeys = [
    "sourceUrl",
    "sourceScript",
    "product",
    "platform",
    "ratio",
    "background",
    "clipDurationSec",
  ] as const;
  const inputs = Object.fromEntries(
    inputKeys
      .filter((key) => raw.inputs?.[key] !== undefined)
      .map((key) => [key, raw.inputs?.[key]]),
  );
  const rewritten = typeof raw.outputs?.rewritten === "string"
    ? raw.outputs.rewritten.slice(0, 10000)
    : undefined;
  return {
    inputs: Object.keys(inputs).length > 0 ? inputs : undefined,
    outputs: rewritten !== undefined ? { rewritten } : undefined,
  };
}

// GET  /api/spokesperson/jobs/[id]            → { job }   (poll / resume)
// PATCH /api/spokesperson/jobs/[id]  { patch } → { job }   (advance a stage)
//
// PATCH shallow-merges inputs/outputs jsonb and bumps credits_spent, so each
// stage only sends its own fields. Owner-scoped via engintel_uid. Fail-soft:
// when the table is absent these return { job: null } and the wizard keeps its
// in-memory state instead of erroring.

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await resolveActiveUserSession(req);
    if (!session.ok || !session.userId) return inactiveSessionResponse(session);
    const userId = session.userId;
    const { id } = await ctx.params;
    const job = await getJob(id, userId);
    if (!job) return NextResponse.json({ job: null }, { status: 200 });
    return NextResponse.json({ job });
  } catch (err) {
    console.error("[spokesperson/jobs/:id GET] error:", err);
    return safeErrorResponse(err);
  }
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await resolveActiveUserSession(req);
    if (!session.ok || !session.userId) return inactiveSessionResponse(session);
    const userId = session.userId;
    const { id } = await ctx.params;

    let patch: JobPatch = {};
    try {
      const body = (await req.json()) as { patch?: JobPatch } | JobPatch;
      // accept either { patch: {...} } or the patch object directly
      patch = ((body as { patch?: JobPatch })?.patch ?? body) as JobPatch;
    } catch {
      return NextResponse.json({ error: "bad json" }, { status: 400 });
    }

    const safePatch = sanitizeClientJobPatch(patch);
    const job = await patchJob(id, userId, safePatch);
    if (!job) return NextResponse.json({ job: null }, { status: 200 });
    return NextResponse.json({ job });
  } catch (err) {
    console.error("[spokesperson/jobs/:id PATCH] error:", err);
    return safeErrorResponse(err);
  }
}
