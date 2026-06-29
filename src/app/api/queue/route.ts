import { NextRequest, NextResponse } from "next/server";
import { resolveUserId, listJobsForUser } from "@/lib/generated-assets";
import { safeErrorResponse } from "@/lib/client-error";

export const maxDuration = 15;

// GET /api/queue — the live 队列任务 panel's data source. Returns the current
// user's most-recent jobs of ANY status plus active/done counts, so the panel
// can show real in-progress + completed generations and poll for updates while
// open. Fail-soft: DB down / no user → empty list (panel shows "no tasks").
export async function GET(req: NextRequest) {
  try {
    const userId = resolveUserId(req);
    const jobs = await listJobsForUser(userId, 15);
    const active = jobs.filter((j) => j.status === "pending").length;
    const done = jobs.filter((j) => j.status === "done").length;
    return NextResponse.json({ jobs, active, done });
  } catch (err) {
    console.error("[queue] error:", err);
    return safeErrorResponse(err);
  }
}
