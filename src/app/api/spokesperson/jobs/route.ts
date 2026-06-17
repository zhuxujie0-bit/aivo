import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/credit-guard";
import { createJob, listJobs, type SpokespersonInputs } from "@/lib/spokesperson-jobs";

export const maxDuration = 30;

// Job orchestration — create a new 复刻 job, or list a user's recent jobs.
// The job persists each stage's product so the 6-step wizard can resume/poll
// and credits reconcile. Fail-soft: if the table/Supabase is absent, create
// returns 200 { job: null } and the wizard runs as an in-memory flow.

// POST /api/spokesperson/jobs  { inputs? } → { job }
export async function POST(req: NextRequest) {
  try {
    const userId = resolveUserId(req);
    if (!userId) {
      return NextResponse.json({ error: "no user" }, { status: 401 });
    }
    let inputs: SpokespersonInputs = {};
    try {
      const body = (await req.json()) as { inputs?: SpokespersonInputs };
      if (body?.inputs && typeof body.inputs === "object") inputs = body.inputs;
    } catch {
      // empty body is fine
    }
    const job = await createJob(userId, inputs);
    return NextResponse.json({ job });
  } catch (err) {
    console.error("[spokesperson/jobs POST] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

// GET /api/spokesperson/jobs → { jobs }
export async function GET(req: NextRequest) {
  try {
    const userId = resolveUserId(req);
    if (!userId) {
      return NextResponse.json({ error: "no user" }, { status: 401 });
    }
    const jobs = await listJobs(userId);
    return NextResponse.json({ jobs });
  } catch (err) {
    console.error("[spokesperson/jobs GET] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
