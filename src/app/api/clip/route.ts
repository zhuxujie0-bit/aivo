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
import { createPending, findById } from "@/lib/generated-assets";
import { safeErrorResponse } from "@/lib/client-error";
import { resolveInput } from "@/lib/media-proxy";
import { isSafePublicHttpsUrl } from "@/lib/url-guard";
import { saveLocalClipJob } from "@/lib/local-clip-jobs";
import { LOCAL_OPENAI_CLIP_MODEL } from "@/lib/local-openai-clip";

export const maxDuration = 300;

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
      transitionStyle,
      inputLanguage,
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
    const normalizedTransitionStyle =
      transitionStyle === "slide" || transitionStyle === "camera" || transitionStyle === "classic"
        ? transitionStyle
        : "classic";

    let submitVideoUrl = hasUrl ? (videoUrl as string).trim() : undefined;
    if (hasAsset) {
      const sourceAsset = await findById((assetId as string).trim());
      const assetSourceUrl = sourceAsset?.kind === "video" ? sourceAsset.urls[0] : "";
      if (assetSourceUrl && isSafePublicHttpsUrl(assetSourceUrl)) {
        submitVideoUrl = assetSourceUrl;
      }
    }

    // 扣费（提交前）。余额不足 → 402；提交失败 → 退款。
    const userId = resolveUserId(req);
    const REASON = "local-openai-clip";
    const chargeRef = randomUUID();
    let charge;
    try {
      charge = await chargeForGeneration(userId, HEYGEN_CLIP_COST, REASON, chargeRef);
    } catch (e) {
      if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
      throw e;
    }

    if (hasMultiUrls) {
      const localJobId = `local-openai-clip-${randomUUID()}`;
      const localContext = JSON.stringify({
        type: "local-openai-multi-remix",
        sourceUrls: videoUrls,
        requestedClipCount: requestedClipCount || 1,
        durationType: Array.isArray(durationTypes) ? String(durationTypes[0] || "30") : "30",
        aspectRatio: normalizedAspectRatio || "portrait",
        transitionStyle: normalizedTransitionStyle,
        language: typeof inputLanguage === "string" ? inputLanguage : "",
        title: typeof title === "string" ? title : "",
        prompt: typeof prompt === "string" ? prompt : "",
      });
      let asset: { id: string } | null = null;
      try {
        const titleStr = typeof title === "string" ? title : "";
        asset = await createPending({
          userId,
          kind: "video",
          provider: "local",
          requestId: localJobId,
          model: LOCAL_OPENAI_CLIP_MODEL,
          cost: charge.charged ? HEYGEN_CLIP_COST : 0,
          chargeRef: charge.charged ? chargeRef : null,
          chargeReason: REASON,
          promptPreview: (titleStr || "多短视频混剪").slice(0, 280),
          context: localContext,
        });
      } catch (e) {
        await charge.refund();
        throw e;
      }
      await saveLocalClipJob(localJobId, localContext);
      return NextResponse.json({ clipJobId: localJobId, chargeRef, assetId: asset?.id });
    }

    const clipJobId = `local-openai-clip-${randomUUID()}`;
    try {
      if (!submitVideoUrl) throw new Error("No usable source video URL found");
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
      const pendingContext = JSON.stringify({
        type: "local-openai-highlights",
        sourceUrl: submitVideoUrl,
        requestedClipCount: requestedClipCount || 1,
        durationType: Array.isArray(durationTypes) ? String(durationTypes[0] || "30") : "30",
        aspectRatio: normalizedAspectRatio || "portrait",
        transitionStyle: normalizedTransitionStyle,
        language: typeof inputLanguage === "string" ? inputLanguage : "",
        title: typeof title === "string" ? title : "",
        prompt: typeof prompt === "string" ? prompt : "",
      });
      asset = await createPending({
        userId,
        kind: "video",
        provider: "local",
        requestId: clipJobId,
        model: LOCAL_OPENAI_CLIP_MODEL,
        cost: charge.charged ? HEYGEN_CLIP_COST : 0,
        chargeRef: charge.charged ? chargeRef : null,
        chargeReason: REASON,
        promptPreview: (titleStr || "AI 视频剪辑").slice(0, 280),
        context: pendingContext,
      });
      await saveLocalClipJob(clipJobId, pendingContext);
    } catch (e) {
      console.error("[local-openai-clip] createPending failed (non-fatal):", String(e));
    }

    return NextResponse.json({ clipJobId, chargeRef, assetId: asset?.id });
  } catch (err) {
    console.error("[local-openai-clip] error:", err);
    return safeErrorResponse(err);
  }
}
