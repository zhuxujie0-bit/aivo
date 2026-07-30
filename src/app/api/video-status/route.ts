import { NextRequest, NextResponse } from "next/server";
import {
  bindPendingRequest,
  findByIdForUser,
  findByRequestIdForUser,
} from "@/lib/generated-assets";
import { pollVideoProvider, captureVideoAsset } from "@/lib/generation-capture";
import { safeErrorResponse, safeClientMessage } from "@/lib/client-error";
import { proxify } from "@/lib/media-proxy";
import { publicBaseUrlFromHeaders, toPublicUrl } from "@/lib/public-url";
import { openVideoToken } from "@/lib/video-token";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";
import {
  completeRenderJobByAsset,
  failRenderJobByAsset,
} from "@/lib/spokesperson-jobs";

export const maxDuration = 30;

function publicProxyUrl(url: string | null | undefined, baseUrl: string): string {
  return toPublicUrl(proxify(url), baseUrl);
}

// Video job status poll. Two responsibilities now:
//   1. Report the provider's status to the still-polling client (unchanged
//      response shape: { status, videoUrl?, error? }).
//   2. CAPTURE the result server-side: when a generated_assets `pending` row
//      exists for this request_id, persist it (markDone) or refund+fail
//      (markFailed) the moment the provider reaches a terminal state — so even
//      if the client poll is the only thing that reaches it, the result is saved
//      to the user's assets and never lost. The background sweeper
//      (src/instrumentation.ts) is the backstop for clients that leave entirely.
//
// Both the poll and the capture go through src/lib/generation-capture.ts, so the
// provider-poll logic never drifts between this route and the sweeper.
export async function GET(req: NextRequest) {
  try {
    const session = await resolveActiveUserSession(req);
    if (!session.ok || !session.userId) return inactiveSessionResponse(session);
    const userId = session.userId;
    const publicBaseUrl = publicBaseUrlFromHeaders(req.headers, req.url);
    const { searchParams } = new URL(req.url);
    const requestId = searchParams.get("requestId");
    const model = searchParams.get("model");
    const provider = searchParams.get("provider");
    const assetId = searchParams.get("assetId");

    if (!requestId?.trim()) {
      return NextResponse.json({ error: "Missing requestId" }, { status: 400 });
    }

    // Preferred path: we have a persisted pending row → capture through the shared
    // helper, which polls the provider AND persists/refunds on a terminal state.
    const opened = openVideoToken(model, provider);
    let asset = await findByRequestIdForUser(requestId, userId).catch(() => null);
    if (!asset && assetId) {
      const reserved = await findByIdForUser(assetId, userId).catch(() => null);
      if (reserved?.request_id === requestId) {
        asset = reserved;
      } else if (
        reserved?.request_id === null
        && reserved.status === "pending"
        && opened.trusted
        && opened.userId === userId
        && opened.requestId === requestId
        && opened.assetId === reserved.id
        && opened.model
      ) {
        asset = await bindPendingRequest(reserved.id, userId, {
          requestId,
          model: opened.model,
          provider: opened.provider,
          meta: opened.spokespersonBackground
            ? {
                spokespersonBackground: opened.spokespersonBackground,
                backgroundStage: "lipsync",
              }
            : {},
        });
      }
    }
    if (asset && asset.status === "pending") {
      const outcome = await captureVideoAsset(asset);
      console.log("[video-status] captured", requestId.slice(0, 16), "→", outcome.status);
      return shape(outcome, publicBaseUrl);
    }
    // Already captured by the sweeper (or a previous poll) → reflect terminal state
    // without re-polling the provider.
    if (asset && asset.status === "done") {
      if (asset.urls[0]) {
        await completeRenderJobByAsset(userId, asset.id, asset.urls[0]);
      }
      return NextResponse.json({
        status: "COMPLETED",
        videoUrl: publicProxyUrl(asset.urls[0], publicBaseUrl),
        assetId: asset.id,
        composition: asset.meta.composition,
        chromaKeyUrl: publicProxyUrl(typeof asset.meta.chromaKeyUrl === "string" ? asset.meta.chromaKeyUrl : "", publicBaseUrl),
      });
    }
    if (asset && asset.status === "failed") {
      await failRenderJobByAsset(userId, asset.id, asset.error || "Video generation failed");
      return NextResponse.json({ status: "FAILED", error: asset.error ? safeClientMessage(asset.error) : "Video generation failed" });
    }

    // Fallback for legacy/no-asset agent jobs. It is allowed only when the model
    // token is cryptographically sealed for this exact user and provider request.
    // A raw task id/model pair from the browser is never sufficient authority.
    if (
      !opened.trusted
      || opened.userId !== userId
      || opened.requestId !== requestId
    ) {
      return NextResponse.json(
        { error: "video job does not belong to this user" },
        { status: 403 },
      );
    }
    const realModel = opened.model;
    const realProvider = opened.provider;
    if (!realModel?.trim() && !(realProvider === "ark" || (!!requestId && requestId.startsWith("cgt-")))) {
      // fal path needs a model; Ark is addressed by task id alone.
      return NextResponse.json({ error: "Missing model" }, { status: 400 });
    }
    const outcome = await pollVideoProvider({ requestId, model: realModel, provider: realProvider });
    console.log("[video-status] poll", requestId.slice(0, 16), "→", outcome.status);
    return shape(outcome, publicBaseUrl);
  } catch (err) {
    console.error("[video-status] error:", err);
    return safeErrorResponse(err);
  }
}

// Map a CaptureOutcome to the JSON the client already parses.
function shape(o: {
  status: string;
  videoUrl?: string;
  error?: string;
  stage?: string;
  assetId?: string;
  composition?: unknown;
  chromaKeyUrl?: string;
}, publicBaseUrl: string): NextResponse {
  if (o.status === "COMPLETED") {
    if (!o.videoUrl) {
      return NextResponse.json({
        status: "FAILED",
        error: o.error ? safeClientMessage(o.error) : "Video completed but no URL found",
      });
    }
    return NextResponse.json({
      status: "COMPLETED",
      videoUrl: publicProxyUrl(o.videoUrl, publicBaseUrl),
      stage: o.stage,
      assetId: o.assetId,
      composition: o.composition,
      chromaKeyUrl: publicProxyUrl(o.chromaKeyUrl, publicBaseUrl),
    });
  }
  if (o.status === "FAILED") {
    return NextResponse.json({ status: "FAILED", error: o.error ? safeClientMessage(o.error) : "Video generation failed", stage: o.stage });
  }
  return NextResponse.json({ status: "IN_PROGRESS", stage: o.stage, assetId: o.assetId });
}
