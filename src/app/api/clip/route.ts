// POST /api/heygen/clip — submit a long video to HeyGen AI Clipping.
//
// Modeled on /api/generate-veo3: charge BEFORE submit, refund on submit-throw.
// Async job — the client polls /api/heygen/clip-status?id=<clipJobId> for the
// resulting clips. Auth: /api/heygen is registered in src/proxy.ts
// PROTECTED_PREFIXES (requires szyqai_auth cookie).
//
// NOTE on refunds: we charge 150 credits BEFORE submit and refund if the submit
// call itself throws. AFTER a successful submit we persist a job-tracking pending
// row (request_id = clipJobId, with cost + chargeRef), which doubles as the
// 我的资产 entry AND the refund anchor: /api/heygen/clip-status refunds off that
// row when HeyGen later FAILS/CANCELS the job (status-guarded markFailed + unique
// ledger ref → fires at most once).

import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
} from "@/lib/credit-guard";
import { HEYGEN_CLIP_COST } from "@/lib/credit-costs";
import { submitAiClipping, submitClipJob, HEYGEN_CLIP_MODEL } from "@/lib/heygen";
import { createPending, findById } from "@/lib/generated-assets";
import { safeErrorResponse } from "@/lib/client-error";
import { resolveInput } from "@/lib/media-proxy";
import { isSafePublicHttpsUrl } from "@/lib/url-guard";
import { stitchVideos } from "@/lib/video-stitch";
import { prepareClipSourceWindows } from "@/lib/clip-source-windows";
import { planSmartClipWindows, type SmartClipWindow } from "@/lib/local-clip-pack";

export const maxDuration = 300;

const CLIP_PACK_PREFIX = "heygen-clip-pack-";

function encodeClipPackId(childJobIds: string[]): string {
  return `${CLIP_PACK_PREFIX}${Buffer.from(JSON.stringify(childJobIds)).toString("base64url")}`;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const {
      videoUrl: rawVideoUrl,
      videoUrls: rawVideoUrls,
      assetId,
      title,
      durationTypes,
      aspectRatio,
      captions,
      prompt,
      clipCount,
    } = body as Record<string, unknown>;

    // Resolve a client-supplied proxied url back to the REAL provider url BEFORE the
    // SSRF/host validation below, so the check (and HeyGen) see the genuine host.
    const videoUrl = typeof rawVideoUrl === "string" ? resolveInput(rawVideoUrl) : rawVideoUrl;
    const videoUrls = Array.isArray(rawVideoUrls)
      ? rawVideoUrls
          .map((url) => (typeof url === "string" ? resolveInput(url).trim() : ""))
          .filter((url) => url.length > 0)
      : [];

    const hasUrl = typeof videoUrl === "string" && videoUrl.trim().length > 0;
    const hasAsset = typeof assetId === "string" && assetId.trim().length > 0;
    const hasMultiUrls = videoUrls.length > 0;
    const sourceCount = Number(hasUrl) + Number(hasAsset) + Number(hasMultiUrls);

    // Exactly one source required.
    if (sourceCount === 0) {
      return NextResponse.json(
        { error: "Provide a source video: videoUrl, videoUrls or assetId is required" },
        { status: 400 },
      );
    }
    if (sourceCount > 1) {
      return NextResponse.json(
        { error: "Provide only one source: videoUrl, videoUrls or assetId" },
        { status: 400 },
      );
    }
    if (hasUrl && !isSafePublicHttpsUrl((videoUrl as string).trim())) {
      return NextResponse.json(
        { error: "videoUrl must be a public https URL" },
        { status: 400 },
      );
    }
    if (hasMultiUrls) {
      if (videoUrls.length < 2) {
        return NextResponse.json(
          { error: "Please provide at least 2 short videos for remix mode" },
          { status: 400 },
        );
      }
      if (videoUrls.length > 10) {
        return NextResponse.json(
          { error: "Please provide no more than 10 short videos for remix mode" },
          { status: 400 },
        );
      }
      const unsafeUrl = videoUrls.find((url) => !isSafePublicHttpsUrl(url));
      if (unsafeUrl) {
        return NextResponse.json(
          { error: "All videoUrls must be public https URLs" },
          { status: 400 },
        );
      }
    }

    const normalizedAspectRatio: "portrait" | "landscape" | "square" | undefined =
      aspectRatio === "landscape" || aspectRatio === "square" || aspectRatio === "portrait"
        ? aspectRatio
        : undefined;
    const requestedClipCount =
      typeof clipCount === "number" && Number.isFinite(clipCount)
        ? Math.min(10, Math.max(1, Math.round(clipCount)))
        : undefined;

    let submitVideoUrl = hasUrl ? (videoUrl as string).trim() : undefined;
    if (hasMultiUrls) {
      submitVideoUrl = await stitchVideos(videoUrls, {
        width: normalizedAspectRatio === "landscape" ? 1920 : 1080,
        height: normalizedAspectRatio === "landscape" ? 1080 : normalizedAspectRatio === "square" ? 1080 : 1920,
        minDurationSec: 30,
      });
    }
    if (hasAsset) {
      const sourceAsset = await findById((assetId as string).trim());
      const assetSourceUrl = sourceAsset?.kind === "video" ? sourceAsset.urls[0] : "";
      if (assetSourceUrl && isSafePublicHttpsUrl(assetSourceUrl)) {
        submitVideoUrl = assetSourceUrl;
      }
    }

    // 扣费（提交前）。余额不足 → 402；提交失败 → 退款。
    const userId = resolveUserId(req);
    const REASON = "heygen-clip";
    const chargeRef = randomUUID();
    let charge;
    try {
      charge = await chargeForGeneration(userId, HEYGEN_CLIP_COST, REASON, chargeRef);
    } catch (e) {
      if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
      throw e;
    }

    let clipJobId: string;
    let childJobIds: string[] = [];
    let clipApiVersion = "v3-clips";
    let smartWindows: SmartClipWindow[] = [];
    try {
      const promptBase = typeof prompt === "string" ? prompt.trim() : "";
      const primaryDurationType = Array.isArray(durationTypes) ? String(durationTypes[0] || "30") : "30";
      const clipCountHint = requestedClipCount
        ? `Generate up to ${requestedClipCount} distinct viral clips. Each clip should be around ${primaryDurationType} seconds if the source has enough usable content. Prioritize separate hooks, non-overlapping moments, product highlights, and direct calls to action. Do not make simple chronological cuts.`
        : "";
      const promptText = [promptBase, promptBase.includes("Generate up to") ? "" : clipCountHint]
        .filter(Boolean)
        .join("\n")
        .slice(0, 2000);

      if (submitVideoUrl) {
        smartWindows = await planSmartClipWindows({
          videoUrl: submitVideoUrl,
          clipCount: requestedClipCount || 1,
          durationType: primaryDurationType,
        }).catch((err) => {
          console.error("[heygen-clip] smart window planning failed (non-fatal):", String(err));
          return [];
        });
      }

      try {
        clipJobId = await submitClipJob({
          videoUrl: hasAsset ? undefined : submitVideoUrl,
          assetId: hasAsset ? (assetId as string).trim() : undefined,
          title: typeof title === "string" ? title : undefined,
          maxClips: requestedClipCount || 1,
          windows: smartWindows.length > 0 ? smartWindows : undefined,
          aspectRatio: normalizedAspectRatio,
          captions: typeof captions === "boolean" ? captions : undefined,
          instruction: promptText || undefined,
        });
        childJobIds = [clipJobId];
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (!message.includes("HeyGen /v3/clips 404")) throw err;

        // Some HeyGen workspaces still do not expose the documented /v3/clips
        // endpoint. Fall back to multiple legacy AI-clipping jobs, then aggregate
        // only real HeyGen results in /api/clip-status. No ffmpeg "fake viral" fill.
        clipApiVersion = "v3-ai-clipping-pack";
        const jobCount = Math.max(1, requestedClipCount || 1);
        const sourceWindows = submitVideoUrl
          ? await prepareClipSourceWindows({
            videoUrl: submitVideoUrl,
            windowCount: jobCount,
            minWindowSeconds: primaryDurationType === "60" ? 60 : primaryDurationType === "180" ? 180 : 30,
          })
          : Array.from({ length: jobCount }, () => "");
        const submissions = await Promise.allSettled(
          Array.from({ length: jobCount }, (_, index) => {
            const perJobPrompt = [
              promptText,
              `Batch ${index + 1}/${jobCount}: this source window is already a different part of the video. Return one distinct highlight only, around ${primaryDurationType} seconds if possible.`,
            ].filter(Boolean).join("\n").slice(0, 500);
            return submitAiClipping({
              videoUrl: hasAsset ? undefined : (sourceWindows[index] || submitVideoUrl),
              assetId: hasAsset ? (assetId as string).trim() : undefined,
              title: typeof title === "string" ? `${title.slice(0, 240)} #${index + 1}` : undefined,
              durationTypes: Array.isArray(durationTypes) ? [primaryDurationType] : undefined,
              aspectRatio: normalizedAspectRatio,
              captions: typeof captions === "boolean" ? captions : undefined,
              prompt: perJobPrompt || undefined,
            });
          }),
        );
        childJobIds = submissions
          .filter((r): r is PromiseFulfilledResult<string> => r.status === "fulfilled")
          .map((r) => r.value);
        if (childJobIds.length === 0) {
          const firstError = submissions.find((r): r is PromiseRejectedResult => r.status === "rejected");
          throw firstError?.reason || err;
        }
        clipJobId = encodeClipPackId(childJobIds);
      }
    } catch (e) {
      await charge.refund();
      throw e;
    }

    // Submit succeeded → persist a job-tracking pending row. It is both the
    // 我的资产 entry (one "clip pack" per job) and the refund anchor that
    // clip-status uses when HeyGen later fails the job. Best-effort: a DB error
    // must NOT fail the request — the credits are already charged and the job is
    // already running on HeyGen.
    let asset: { id: string } | null = null;
    try {
      const titleStr = typeof title === "string" ? title : "";
      asset = await createPending({
        userId,
        kind: "video",
        provider: "heygen",
        requestId: clipJobId, // the ai_clipping_id
        model: HEYGEN_CLIP_MODEL,
        cost: charge.charged ? HEYGEN_CLIP_COST : 0,
        chargeRef: charge.charged ? chargeRef : null,
        chargeReason: REASON,
        promptPreview: (titleStr || "AI 视频剪辑").slice(0, 280),
        context: JSON.stringify({
          type: clipApiVersion,
          sourceUrl: submitVideoUrl,
          childJobIds,
          requestedClipCount: requestedClipCount || 1,
          durationType: Array.isArray(durationTypes) ? String(durationTypes[0] || "30") : "30",
          aspectRatio: normalizedAspectRatio || "portrait",
          smartWindows,
        }),
      });
    } catch (e) {
      console.error("[heygen-clip] createPending failed (non-fatal):", String(e));
    }

    return NextResponse.json({ clipJobId, chargeRef, assetId: asset?.id });
  } catch (err) {
    console.error("[heygen-clip] error:", err);
    return safeErrorResponse(err);
  }
}
