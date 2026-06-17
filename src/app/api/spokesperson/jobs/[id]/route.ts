import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/credit-guard";
import { getJob, patchJob, type JobPatch } from "@/lib/spokesperson-jobs";

export const maxDuration = 30;

// GET  /api/spokesperson/jobs/[id]            → { job }   (poll / resume)
// PATCH /api/spokesperson/jobs/[id]  { patch } → { job }   (advance a stage)
//
// PATCH shallow-merges inputs/outputs jsonb and bumps credits_spent, so each
// stage only sends its own fields. Owner-scoped via engintel_uid. Fail-soft:
// when the table is absent these return { job: null } and the wizard keeps its
// in-memory state instead of erroring.

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const userId = resolveUserId(req);
    if (!userId) return NextResponse.json({ error: "no user" }, { status: 401 });
    const { id } = await ctx.params;
    const job = await getJob(id, userId);
    if (!job) return NextResponse.json({ job: null }, { status: 200 });
    return NextResponse.json({ job });
  } catch (err) {
    console.error("[spokesperson/jobs/:id GET] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const userId = resolveUserId(req);
    if (!userId) return NextResponse.json({ error: "no user" }, { status: 401 });
    const { id } = await ctx.params;

    let patch: JobPatch = {};
    try {
      const body = (await req.json()) as { patch?: JobPatch } | JobPatch;
      // accept either { patch: {...} } or the patch object directly
      patch = ((body as { patch?: JobPatch })?.patch ?? body) as JobPatch;
    } catch {
      return NextResponse.json({ error: "bad json" }, { status: 400 });
    }

    const job = await patchJob(id, userId, patch);
    if (!job) return NextResponse.json({ job: null }, { status: 200 });
    return NextResponse.json({ job });
  } catch (err) {
    console.error("[spokesperson/jobs/:id PATCH] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
