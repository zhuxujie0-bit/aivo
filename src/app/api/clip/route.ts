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
import { markFailed } from "@/lib/generated-assets";
import { safeErrorResponse } from "@/lib/client-error";
import { resolveInput } from "@/lib/media-proxy";
import { isSafePublicHttpsUrl } from "@/lib/url-guard";
import {
  isLocalClipRuntimeFallbackEnabled,
  registerLocalClipRuntimeJob,
} from "@/lib/local-clip-runtime";
import {
  ClipUploadValidationError,
  assertClipSourceSet,
} from "@/lib/clip-large-upload-contract";
import { ensureClipLargeUploadSchema } from "@/lib/clip-large-upload-schema";
import {
  createClipLargeJob,
  getClipUploadForUser,
} from "@/lib/clip-large-upload-store";
import { getPool } from "@/lib/pg";
import {
  inactiveSessionResponse,
  resolveActiveUserSession,
} from "@/lib/user-session";

export const maxDuration = 300;

const LOCAL_CLIP_MODEL = "local-smart-clip-pack";

function durationTypeFromBody(value: unknown): string {
  return Array.isArray(value) ? String(value[0] || "30") : "30";
}

async function submitLargeClipJob(
  req: NextRequest,
  body: Record<string, unknown>,
): Promise<NextResponse> {
  const session = await resolveActiveUserSession(req);
  if (!session.ok || !session.userId) return inactiveSessionResponse(session);
  if (!getPool()) {
    return NextResponse.json(
      { error: "大文件剪辑服务暂不可用，请稍后重试" },
      { status: 503 },
    );
  }

  const singleId =
    typeof body.clipUploadId === "string" ? body.clipUploadId.trim() : "";
  const hasIdsField = Array.isArray(body.clipUploadIds);
  const multipleIds = hasIdsField
    ? (body.clipUploadIds as unknown[])
        .map((value) => (typeof value === "string" ? value.trim() : ""))
        .filter(Boolean)
    : [];
  if ((singleId && hasIdsField) || (!singleId && !hasIdsField)) {
    return NextResponse.json(
      { error: "clipUploadId 与 clipUploadIds 必须且只能提供一个" },
      { status: 400 },
    );
  }
  const uploadIds = singleId ? [singleId] : multipleIds;
  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (uploadIds.some((id) => !uuidPattern.test(id))) {
    return NextResponse.json({ error: "视频上传记录无效" }, { status: 400 });
  }

  try {
    await ensureClipLargeUploadSchema();
    const uploads = [];
    for (const uploadId of uploadIds) {
      const upload = await getClipUploadForUser(uploadId, session.userId);
      if (!upload || upload.state !== "ready") {
        return NextResponse.json(
          { error: "视频尚未完成上传，无法开始剪辑" },
          { status: 409 },
        );
      }
      uploads.push(upload);
    }
    const mode = singleId ? "single" : "multi";
    assertClipSourceSet(
      uploads.map((upload) => ({ id: upload.id, bytes: upload.expectedBytes })),
      mode,
    );

    const requestedClipCount =
      typeof body.clipCount === "number" && Number.isFinite(body.clipCount)
        ? Math.min(10, Math.max(1, Math.round(body.clipCount)))
        : 1;
    const aspectRatio =
      body.aspectRatio === "landscape" || body.aspectRatio === "square"
        ? body.aspectRatio
        : "portrait";
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const reason = "local-smart-clip";
    const chargeRef = randomUUID();
    let charge;
    try {
      charge = await chargeForGeneration(
        session.userId,
        CLIP_COST,
        reason,
        chargeRef,
      );
    } catch (error) {
      if (error instanceof GuardInsufficient) {
        return insufficientCreditsResponse(error.balance, error.needed);
      }
      throw error;
    }

    const assetRequestId = `large-clip-${randomUUID()}`;
    let asset: { id: string } | null = null;
    try {
      asset = await createPending({
        userId: session.userId,
        kind: "video",
        provider: "local",
        requestId: assetRequestId,
        model: LOCAL_CLIP_MODEL,
        cost: charge.charged ? CLIP_COST : 0,
        chargeRef: charge.charged ? chargeRef : null,
        chargeReason: reason,
        promptPreview: (title || (mode === "multi" ? "多短视频混剪" : "AI 视频剪辑")).slice(0, 280),
        context: JSON.stringify({
          type: mode === "multi" ? "large-multi-remix" : "large-highlights",
          uploadIds,
        }),
      });
      if (!asset) throw new Error("clip_large_asset_create_failed");
      const job = await createClipLargeJob({
        assetId: asset.id,
        userId: session.userId,
        mode,
        uploadIds,
        requestedClipCount,
        durationType: durationTypeFromBody(body.durationTypes),
        aspectRatio,
        title: title || null,
        prompt: typeof body.prompt === "string" ? body.prompt.slice(0, 2_000) : null,
        captions: typeof body.captions === "boolean" ? body.captions : null,
      });
      return NextResponse.json({
        clipJobId: `large-clip-${job.id}`,
        chargeRef,
        assetId: asset.id,
      });
    } catch (error) {
      if (asset) await markFailed(asset.id, "无法创建大文件剪辑任务").catch(() => null);
      if (charge.charged) await charge.refund();
      throw error;
    }
  } catch (error) {
    if (error instanceof ClipUploadValidationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const bodyRecord = body as Record<string, unknown>;
    const hasLargeSingle =
      typeof bodyRecord.clipUploadId === "string" &&
      bodyRecord.clipUploadId.trim().length > 0;
    const hasLargeMultiple = Array.isArray(bodyRecord.clipUploadIds);
    const hasLegacySource =
      (typeof bodyRecord.videoUrl === "string" && bodyRecord.videoUrl.trim().length > 0) ||
      (Array.isArray(bodyRecord.videoUrls) && bodyRecord.videoUrls.length > 0) ||
      (typeof bodyRecord.assetId === "string" && bodyRecord.assetId.trim().length > 0);
    if ((hasLargeSingle || hasLargeMultiple) && hasLegacySource) {
      return NextResponse.json(
        { error: "私有上传记录不能与 videoUrl、videoUrls 或 assetId 同时使用" },
        { status: 400 },
      );
    }
    if (hasLargeSingle || hasLargeMultiple) {
      return submitLargeClipJob(req, bodyRecord);
    }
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
    } = bodyRecord;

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
        durationType: durationTypeFromBody(durationTypes),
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
      durationType: durationTypeFromBody(durationTypes),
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
