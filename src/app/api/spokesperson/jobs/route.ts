import { NextRequest, NextResponse } from "next/server";
import { createJob, listJobs } from "@/lib/spokesperson-jobs";
import { safeErrorResponse } from "@/lib/client-error";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";

export const maxDuration = 30;

// Job orchestration — create a new 复刻 job, or list a user's recent jobs.
// The job persists each stage's product so the 6-step wizard can resume/poll
// and credits reconcile. Fail-soft: if the table/Supabase is absent, create
// returns 200 { job: null } and the wizard runs as an in-memory flow.

// POST /api/spokesperson/jobs  { inputs? } → { job }
export async function POST(req: NextRequest) {
  try {
    const session = await resolveActiveUserSession(req);
    if (!session.ok || !session.userId) return inactiveSessionResponse(session);
    const userId = session.userId;
    await req.json().catch(() => ({}));
    const job = await createJob(userId);
    return NextResponse.json({ job });
  } catch (err) {
    console.error("[spokesperson/jobs POST] error:", err);
    return safeErrorResponse(err);
  }
}

// GET /api/spokesperson/jobs → { jobs }
export async function GET(req: NextRequest) {
  try {
    const session = await resolveActiveUserSession(req);
    if (!session.ok || !session.userId) return inactiveSessionResponse(session);
    const userId = session.userId;
    const jobs = await listJobs(userId);
    return NextResponse.json({ jobs });
  } catch (err) {
    console.error("[spokesperson/jobs GET] error:", err);
    return safeErrorResponse(err);
  }
}
