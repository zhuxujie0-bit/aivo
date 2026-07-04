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
import { generateLocalClipPack } from "@/lib/local-clip-pack";

export const maxDuration = 300;

interface ClipJobContext {
  type?: string;
  sourceUrl?: string;
  requestedClipCount?: number;
  durationType?: string;
  aspectRatio?: "portrait" | "landscape" | "square";
}

function parseClipContext(context: string | null | undefined): ClipJobContext {
  if (!context) return {};
  try {
    const parsed = JSON.parse(context) as ClipJobContext;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function clipCountFromContext(ctx: ClipJobContext): number {
  const n = Number(ctx.requestedClipCount);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(10, Math.round(n)));
}

function proxifyClips(clips: ClipResult[]): ClipResult[] {
  return clips.map((c) => ({
    ...c,
    videoUrl: proxify(c.videoUrl),
    thumbnailUrl: proxify(c.thumbnailUrl),
  }));
}

function clipsFromAssetUrls(urls: string[], ctx: ClipJobContext): ClipResult[] {
  return urls.map((url, index) => ({
    id: `stored-${index + 1}`,
    status: "completed",
    durationSeconds: ctx.durationType === "60" ? 60 : ctx.durationType === "180" ? 180 : ctx.durationType === "long" ? 240 : 30,
    aspectRatio: ctx.aspectRatio || "",
    title: `爆款短视频 ${index + 1}`,
    viralityScore: Math.max(60, 96 - index * 4),
    thumbnailUrl: "",
    videoUrl: url,
  }));
}

export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id || !id.trim()) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }
    const jobId = id.trim();

    if (jobId.startsWith("local-clip-")) {
      const asset = await findByRequestId(jobId);
      if (!asset) {
        return NextResponse.json({
          status: "running",
          progress: 20,
          clips: [],
        });
      }
      if (asset.status === "failed") {
        return NextResponse.json({
          status: "failed",
          progress: 100,
          failureMessage: asset.error || "Local clipping failed",
          clips: [],
        });
      }
      if (asset.status === "done") {
        const [, durationText, aspectText] = String(asset.context || "").split(":");
        const durationSeconds = Number(durationText) || 0;
        const aspectRatio = aspectText || "";
        return NextResponse.json({
          status: "completed",
          progress: 100,
          clips: asset.urls.map((url, index) => ({
            id: `local-${index + 1}`,
            status: "completed",
            durationSeconds,
            aspectRatio,
            title: `爆款短视频 ${index + 1}`,
            viralityScore: Math.max(60, 96 - index * 4),
            thumbnailUrl: proxify(index === 0 ? asset.thumbnail_url || url : ""),
            videoUrl: proxify(url),
          })),
        });
      }
      return NextResponse.json({
        status: "running",
        progress: 70,
        clips: [],
      });
    }

    const result = await getAiClippingStatus(jobId);
    const jobRow = await findByRequestId(jobId);
    const ctx = parseClipContext(jobRow?.context);
    const requestedClipCount = clipCountFromContext(ctx);

    if (result.status === "completed" && jobRow?.status === "done" && jobRow.urls.length > 0) {
      const storedClips = clipsFromAssetUrls(jobRow.urls, ctx);
      return NextResponse.json({
        status: "completed",
        progress: 100,
        clips: proxifyClips(storedClips),
      });
    }

    if (result.status === "completed") {
      // Persist one "clip pack" row: all completed clip urls + the highest-virality
      // clip's thumbnail. Best-effort — never fail the status response on a DB error.
      let completed = result.clips.filter((c) => c.status === "completed" && c.videoUrl);
      if (completed.length < requestedClipCount && ctx.sourceUrl) {
        try {
          const fallbackClips = await generateLocalClipPack({
            videoUrl: ctx.sourceUrl,
            clipCount: requestedClipCount - completed.length,
            durationType: ctx.durationType || "30",
            aspectRatio: ctx.aspectRatio || "portrait",
            title: "补齐短视频",
          });
          completed = [...completed, ...fallbackClips];
        } catch (err) {
          console.error("[heygen-clip-status] local fallback failed:", String(err));
        }
      }

      try {
        if (jobRow && jobRow.status === "pending") {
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

      return NextResponse.json({
        status: "completed",
        progress: 100,
        failureMessage: completed.length < requestedClipCount
          ? result.failureMessage || `HeyGen only returned ${completed.length} clips`
          : result.failureMessage,
        clips: proxifyClips(completed),
      });
    } else if (result.status === "failed" || result.status === "cancelled") {
      if (ctx.sourceUrl && requestedClipCount > 0) {
        try {
          const fallbackClips = await generateLocalClipPack({
            videoUrl: ctx.sourceUrl,
            clipCount: requestedClipCount,
            durationType: ctx.durationType || "30",
            aspectRatio: ctx.aspectRatio || "portrait",
            title: "备用短视频",
          });
          if (jobRow && jobRow.status === "pending") {
            await markDone(jobRow.id, fallbackClips.map((clip) => clip.videoUrl), {
              thumbnailUrl: fallbackClips[0]?.thumbnailUrl || fallbackClips[0]?.videoUrl,
            });
          }
          return NextResponse.json({
            status: "completed",
            progress: 100,
            failureMessage: result.failureMessage
              ? `HeyGen 智能剪辑失败，已使用本地剪辑兜底：${result.failureMessage}`
              : "HeyGen 智能剪辑失败，已使用本地剪辑兜底",
            clips: proxifyClips(fallbackClips),
          });
        } catch (err) {
          console.error("[heygen-clip-status] failed-job local fallback failed:", String(err));
        }
      }

      // Fail the job row. The refundForAsset call below is now a NO-OP for clips:
      // it returns early on the "heygen-" model prefix (mirror-the-provider policy
      // — HeyGen doesn't refund us, so a failed clip isn't refunded). The call is
      // kept (idempotent, status-guarded) so non-HeyGen jobs would still refund.
      try {
        if (jobRow) {
          const failed = await markFailed(
            jobRow.id,
            result.failureMessage || `HeyGen clipping ${result.status}`,
          );
          if (failed) await refundForAsset(failed);
        }
      } catch (err) {
        console.error("[heygen-clip-status] refund-on-fail failed:", String(err));
      }
    }

    return NextResponse.json({
      status: result.status,
      progress: result.progress,
      failureMessage: result.failureMessage,
      // proxify the client-facing copy only — markDone above already consumed the raw urls.
      clips: proxifyClips(result.clips),
    });
  } catch (err) {
    console.error("[heygen-clip-status] error:", err);
    return safeErrorResponse(err);
  }
}
