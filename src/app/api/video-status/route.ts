import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { findByRequestId } from "@/lib/generated-assets";
import { pollVideoProvider, captureVideoAsset } from "@/lib/generation-capture";
import { safeErrorResponse, safeClientMessage } from "@/lib/client-error";
import { proxify } from "@/lib/media-proxy";
import { openVideoToken } from "@/lib/video-token";
import { heygenKindFromModel } from "@/lib/heygen";
import {
  advanceBackgroundProcessing,
  parseSpokespersonBackground,
} from "@/lib/spokesperson-background";
import {
  clearLocalBackgroundJob,
  getLocalBackgroundJob,
  updateLocalBackgroundJob,
} from "@/lib/local-spokesperson-background";

export const maxDuration = 30;

fal.config({ credentials: process.env.FAL_KEY });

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
    const { searchParams } = new URL(req.url);
    const requestId = searchParams.get("requestId");
    const model = searchParams.get("model");
    const provider = searchParams.get("provider");

    if (!requestId?.trim()) {
      return NextResponse.json({ error: "Missing requestId" }, { status: 400 });
    }

    // Preferred path: we have a persisted pending row → capture through the shared
    // helper, which polls the provider AND persists/refunds on a terminal state.
    const asset = await findByRequestId(requestId).catch(() => null);
    if (asset && asset.status === "pending") {
      const outcome = await captureVideoAsset(asset);
      console.log("[video-status] captured", requestId.slice(0, 16), "→", outcome.status);
      return shape(outcome);
    }
    // Already captured by the sweeper (or a previous poll) → reflect terminal state
    // without re-polling the provider.
    if (asset && asset.status === "done") {
      return NextResponse.json({
        status: "COMPLETED",
        videoUrl: proxify(asset.urls[0]),
        assetId: asset.id,
        composition: asset.meta.composition,
        chromaKeyUrl: proxify(typeof asset.meta.chromaKeyUrl === "string" ? asset.meta.chromaKeyUrl : ""),
      });
    }
    if (asset && asset.status === "failed") {
      return NextResponse.json({ status: "FAILED", error: asset.error ? safeClientMessage(asset.error) : "Video generation failed" });
    }

    // Fallback (no persisted row — e.g. a job submitted before this change, or
    // the DB is down): poll the provider inline exactly as before, no persistence.
    // The client sends back the opaque token (in `model`); recover the real
    // model/provider for the fallback poll. (The normal path above used the DB
    // row and never needed this.)
    const {
      model: realModel,
      provider: realProvider,
      spokespersonBackground: tokenBackground,
    } = openVideoToken(model, provider);
    if (!realModel?.trim() && !(realProvider === "ark" || (!!requestId && requestId.startsWith("cgt-")))) {
      // fal path needs a model; Ark is addressed by task id alone.
      return NextResponse.json({ error: "Missing model" }, { status: 400 });
    }
    const outcome = await pollVideoProvider({ requestId, model: realModel, provider: realProvider });
    if (outcome.status === "COMPLETED" && outcome.videoUrl && heygenKindFromModel(realModel) === "lipsync") {
      try {
        const existing = getLocalBackgroundJob(requestId);
        const background = existing?.spokespersonBackground ?? parseSpokespersonBackground(tokenBackground);
        if (background.mode !== "original") {
          const processed = await advanceBackgroundProcessing(existing ?? { spokespersonBackground: background }, outcome.videoUrl);
          updateLocalBackgroundJob(requestId, processed.meta);
          if (processed.status === "COMPLETED" && processed.videoUrl) {
            clearLocalBackgroundJob(requestId);
            return shape({
              status: "COMPLETED",
              videoUrl: processed.videoUrl,
              stage: processed.stage,
              composition: processed.meta.composition,
              chromaKeyUrl: processed.meta.chromaKeyUrl,
            });
          }
          if (processed.status === "FAILED") {
            clearLocalBackgroundJob(requestId);
            return shape({ status: "FAILED", error: processed.error, stage: processed.stage });
          }
          return shape({ status: "IN_PROGRESS", stage: processed.stage });
        }
      } catch (error) {
        console.error("[video-status] local background fallback failed:", error);
        return shape({ status: "FAILED", error: error instanceof Error ? error.message : "背景处理失败" });
      }
    }
    console.log("[video-status] poll", requestId.slice(0, 16), "→", outcome.status);
    return shape(outcome);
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
}): NextResponse {
  if (o.status === "COMPLETED") {
    if (!o.videoUrl) {
      return NextResponse.json({ status: "COMPLETED", error: o.error ? safeClientMessage(o.error) : "Video completed but no URL found" });
    }
    return NextResponse.json({
      status: "COMPLETED",
      videoUrl: proxify(o.videoUrl),
      stage: o.stage,
      assetId: o.assetId,
      composition: o.composition,
      chromaKeyUrl: proxify(o.chromaKeyUrl),
    });
  }
  if (o.status === "FAILED") {
    return NextResponse.json({ status: "FAILED", error: o.error ? safeClientMessage(o.error) : "Video generation failed", stage: o.stage });
  }
  return NextResponse.json({ status: "IN_PROGRESS", stage: o.stage, assetId: o.assetId });
}
