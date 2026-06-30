// GET /api/heygen/clip-status?id=<ai_clipping_id> — poll an AI Clipping job.
//
// Returns the job's normalized { status, progress, clips } — the wizard renders
// rich per-clip data straight from this live response. Server-side persistence is
// just the safety net so a result is not lost if the user leaves the page.
//
// Persistence model: the submit route (/api/heygen/clip) created ONE job-tracking
// pending row (request_id = the ai_clipping_id, carrying cost + charge_ref). We
// resolve it here by findByRequestId(jobId) and:
//   · completed  → markDone(jobRow, [completed clip urls], { highest-virality thumb })
//                  → ONE "clip pack" row in 我的资产 (v1 trade-off vs one-row-per-clip).
//   · failed/cancelled → markFailed(jobRow); NO auto-refund — refundForAsset no-ops
//                  on the "heygen-" model prefix (mirror-the-provider policy: HeyGen
//                  doesn't refund us, so a failed clip is not refunded to the user).
// Both are status-guarded (pending → done/failed). All best-effort: a DB
// error never fails the status response.
//
// Auth: /api/heygen is registered in src/proxy.ts PROTECTED_PREFIXES.

import { NextRequest, NextResponse } from "next/server";
import { getAiClippingStatus, type ClipResult } from "@/lib/heygen";
import { markDone, markFailed, findByRequestId } from "@/lib/generated-assets";
import { refundForAsset } from "@/lib/generation-capture";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify } from "@/lib/media-proxy";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id || !id.trim()) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }
    const jobId = id.trim();

    const result = await getAiClippingStatus(jobId);

    if (result.status === "completed") {
      // Persist one "clip pack" row: all completed clip urls + the highest-virality
      // clip's thumbnail. Best-effort — never fail the status response on a DB error.
      try {
        const jobRow = await findByRequestId(jobId);
        if (jobRow && jobRow.status === "pending") {
          const completed = result.clips.filter((c) => c.status === "completed" && c.videoUrl);
          const urls = completed.map((c) => c.videoUrl);
          const best = completed.reduce<ClipResult | null>(
            (top, c) => (!top || c.viralityScore > top.viralityScore ? c : top),
            null,
          );
          await markDone(jobRow.id, urls, { thumbnailUrl: best?.thumbnailUrl || undefined });
        }
      } catch (err) {
        console.error("[heygen-clip-status] persist completed failed:", String(err));
      }
    } else if (result.status === "failed" || result.status === "cancelled") {
      // Fail the job row. The refundForAsset call below is now a NO-OP for clips:
      // it returns early on the "heygen-" model prefix (mirror-the-provider policy
      // — HeyGen doesn't refund us, so a failed clip isn't refunded). The call is
      // kept (idempotent, status-guarded) so non-HeyGen jobs would still refund.
      try {
        const jobRow = await findByRequestId(jobId);
        if (jobRow) {
          const failed = await markFailed(jobRow.id, `HeyGen clipping ${result.status}`);
          if (failed) await refundForAsset(failed);
        }
      } catch (err) {
        console.error("[heygen-clip-status] refund-on-fail failed:", String(err));
      }
    }

    return NextResponse.json({
      status: result.status,
      progress: result.progress,
      // proxify the client-facing copy only — markDone above already consumed the raw urls.
      clips: result.clips.map((c) => ({ ...c, videoUrl: proxify(c.videoUrl), thumbnailUrl: proxify(c.thumbnailUrl) })),
    });
  } catch (err) {
    console.error("[heygen-clip-status] error:", err);
    return safeErrorResponse(err);
  }
}
