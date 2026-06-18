// POST /api/agent/run/stop — the 停止 control (design spec §4.3, Claude-Code
// interruptibility). Flips the run's stop flag + status='stopped' in PG. The loop
// re-reads the fresh run at the top of every turn and halts gracefully: it lets the
// in-flight tool finish (so 算力 already spent yields an asset), then stops — no new
// generation starts after stop. Already-completed assets stay on the canvas.
//
// Auth: covered by /api/agent under src/proxy.ts PROTECTED_PREFIXES.

import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/credit-guard";
import { requestStop } from "@/lib/agent/run-state";

export async function POST(req: NextRequest) {
  let runId: string | undefined;
  try {
    const body = await req.json();
    runId = typeof body.runId === "string" ? body.runId : undefined;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  if (!runId) {
    return NextResponse.json({ error: "missing runId" }, { status: 400 });
  }

  const userId = resolveUserId(req);
  const run = await requestStop(runId, userId ?? "anon");
  if (!run) {
    // Fail-soft: if the DB is unavailable the loop can't be persisted-stopped, but
    // the client closing the SSE reader also halts streaming. Report it plainly.
    return NextResponse.json({ ok: false, error: "run not found or db unavailable" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, status: run.status });
}
