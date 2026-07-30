// POST /api/clip - create a deployable local smart-clipping job.
//
// The old provider submit step is intentionally skipped here. We only persist a
// pending asset row with enough source metadata for /api/clip-status to generate
// the clip pack using the local ffmpeg/OpenAI pipeline, then the client polls.

import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
} from "@/lib/credit-guard";
import { HEYGEN_CLIP_COST as CLIP_COST } from "@/lib/credit-costs";
import { createPending, findById } from "@/lib/generated-assets";
import { safeErrorResponse } from "@/lib/client-error";
import { resolveInput } from "@/lib/media-proxy";
import { isSafePublicHttpsUrl } from "@/lib/url-guard";
import {
  isLocalClipRuntimeFallbackEnabled,
  registerLocalClipRuntimeJob,
} from "@/lib/local-clip-runtime";

export const maxDuration = 300;

const LOCAL_CLIP_MODEL = "local-smart-clip-pack";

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

    // Resolve a client-supplied proxied url back to the real provider url before
    // validation, so the check sees the genuine host.
    const videoUrl = typeof rawVideoUrl === "string" ? resolveInput(rawVideoUrl) : rawVideoUrl;
    const videoUrls = Array.isArray(rawVideoUrls)
      ? videoUrlsFromBody(rawVideoUrls)
      : [];

    const hasUrl = typeof videoUrl === "string" && videoUrl.trim().length > 0;
    const hasAsset = typeof assetId === "string" && assetId.trim().length > 0;
    const hasMultiUrls = videoUrls.length > 0;
    const sourceCount = Number(hasUrl) + Number(hasAsset) + Number(hasMultiUrls);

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
    if (hasAsset) {
      const sourceAsset = await findById((assetId as string).trim());
      const assetSourceUrl = sourceAsset?.kind === "video" ? sourceAsset.urls[0] : "";
      if (assetSourceUrl && isSafePublicHttpsUrl(assetSourceUrl)) {
        submitVideoUrl = assetSourceUrl;
      }
    }

    const userId = resolveUserId(req);
    const REASON = "local-smart-clip";
    const chargeRef = randomUUID();
    let charge;
    try {
      charge = await chargeForGeneration(userId, CLIP_COST, REASON, chargeRef);
    } catch (e) {
      if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
      throw e;
    }

    if (hasMultiUrls) {
      const localJobId = `deferred-clip-${randomUUID()}`;
      let asset: { id: string } | null = null;
      const titleStr = typeof title === "string" ? title : "";
      const context = JSON.stringify({
        type: "local-multi-remix",
        sourceUrls: videoUrls,
        requestedClipCount: requestedClipCount || 1,
        durationType: Array.isArray(durationTypes) ? String(durationTypes[0] || "30") : "30",
        aspectRatio: normalizedAspectRatio || "portrait",
        title: titleStr,
        prompt: typeof prompt === "string" ? prompt : "",
        captions: typeof captions === "boolean" ? captions : undefined,
      });
      try {
        asset = await createPending({
          userId,
          kind: "video",
          provider: "local",
          requestId: localJobId,
          model: LOCAL_CLIP_MODEL,
          cost: charge.charged ? CLIP_COST : 0,
          chargeRef: charge.charged ? chargeRef : null,
          chargeReason: REASON,
          promptPreview: (titleStr || "多短视频混剪").slice(0, 280),
          context,
        });
      } catch (e) {
        await charge.refund();
        throw e;
      }
      if (!asset) {
        if (isLocalClipRuntimeFallbackEnabled()) {
          registerLocalClipRuntimeJob({ jobId: localJobId, context, createdAt: Date.now() });
          return NextResponse.json({ clipJobId: localJobId, chargeRef, assetId: null, runtimeFallback: true });
        }
        if (charge.charged) await charge.refund();
        return NextResponse.json(
          { error: "本地剪辑服务暂不可用，请稍后重试" },
          { status: 503 },
        );
      }
      return NextResponse.json({ clipJobId: localJobId, chargeRef, assetId: asset?.id });
    }

    if (!submitVideoUrl) {
      if (charge.charged) await charge.refund();
      return NextResponse.json(
        { error: "Selected asset is not a valid public video source" },
        { status: 400 },
      );
    }

    const localJobId = `deferred-clip-${randomUUID()}`;
    let asset: { id: string } | null = null;
    const titleStr = typeof title === "string" ? title : "";
    const context = JSON.stringify({
      type: "local-highlights",
      sourceUrl: submitVideoUrl,
      requestedClipCount: requestedClipCount || 1,
      durationType: Array.isArray(durationTypes) ? String(durationTypes[0] || "30") : "30",
      aspectRatio: normalizedAspectRatio || "portrait",
      title: titleStr,
      prompt: typeof prompt === "string" ? prompt : "",
      captions: typeof captions === "boolean" ? captions : undefined,
    });
    try {
      asset = await createPending({
        userId,
        kind: "video",
        provider: "local",
        requestId: localJobId,
        model: LOCAL_CLIP_MODEL,
        cost: charge.charged ? CLIP_COST : 0,
        chargeRef: charge.charged ? chargeRef : null,
        chargeReason: REASON,
        promptPreview: (titleStr || "AI 视频剪辑").slice(0, 280),
        context,
      });
    } catch (e) {
      await charge.refund();
      throw e;
    }

    if (!asset) {
      if (isLocalClipRuntimeFallbackEnabled()) {
        registerLocalClipRuntimeJob({ jobId: localJobId, context, createdAt: Date.now() });
        return NextResponse.json({ clipJobId: localJobId, chargeRef, assetId: null, runtimeFallback: true });
      }
      if (charge.charged) await charge.refund();
      return NextResponse.json(
        { error: "本地剪辑服务暂不可用，请稍后重试" },
        { status: 503 },
      );
    }

    return NextResponse.json({ clipJobId: localJobId, chargeRef, assetId: asset?.id });
  } catch (err) {
    console.error("[clip] error:", err);
    return safeErrorResponse(err);
  }
}

function videoUrlsFromBody(rawVideoUrls: unknown[]): string[] {
  return rawVideoUrls
    .map((url) => (typeof url === "string" ? resolveInput(url).trim() : ""))
    .filter((url) => url.length > 0);
}
