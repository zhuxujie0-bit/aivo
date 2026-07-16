// Shared video-result capture — the single place that turns a pending video
// asset row into a persisted result (or a refunded failure). Used by BOTH:
//   · /api/video-status   (when the client is still polling), and
//   · the background sweeper in src/instrumentation.ts (when the client left).
// Keeping it here means the "poll provider → markDone / markFailed+refund" logic
// never drifts between the two callers.
//
// Idempotency / race-safety: markDone & markFailed are status-guarded
// (pending → done/failed only). The refund fires ONLY when markFailed actually
// flips a row (returns non-null), so a job captured by client-poll AND sweeper
// can't be double-refunded. The refund itself is also idempotent by its ref
// (`refund:<charge_ref>`), so even a reconstructed ref is safe to replay.

import { fal } from "@fal-ai/client";
import { getArkTask, type NormalizedStatus } from "@/lib/ark-video";
import { markDone, markFailed, updatePendingMeta, type GeneratedAsset } from "@/lib/generated-assets";
import { getHeyGenStatus, heygenKindFromModel, HEYGEN_CLIP_MODEL } from "@/lib/heygen";
import { refundCredits } from "@/lib/credits";
import { advanceBackgroundProcessing, type BackgroundProcessingMeta } from "@/lib/spokesperson-background";

export interface CaptureOutcome {
  status: NormalizedStatus; // IN_PROGRESS | COMPLETED | FAILED
  videoUrl?: string;
  error?: string;
  stage?: "lipsync" | "cutout" | "compositing";
  assetId?: string;
  composition?: BackgroundProcessingMeta["composition"];
  chromaKeyUrl?: string;
}

function backgroundMeta(asset: GeneratedAsset): BackgroundProcessingMeta | null {
  const meta = asset.meta as BackgroundProcessingMeta;
  return meta?.spokespersonBackground && meta.spokespersonBackground.mode !== "original" ? meta : null;
}

/**
 * Poll the provider for a video job's current state, normalized to the same
 * vocabulary /api/video-status already emits.
 *   - Ark  → getArkTask(taskId)  (clean "fetch result by taskId").
 *   - fal  → fal.queue.status(); on COMPLETED, fal.queue.result() for the url.
 * `provider` may be explicit ("ark"/"fal"); when absent we infer Ark from the
 * `cgt-` task-id prefix (Ark ids start with "cgt-"), else treat as fal.
 */
export async function pollVideoProvider(args: {
  requestId: string;
  model: string | null;
  provider?: string | null;
}): Promise<CaptureOutcome> {
  const { requestId, model } = args;

  // HeyGen 口播数字人: model is "heygen-image" / "heygen-lipsync" (no "/" and not
  // a "cgt-" id, so it must be caught BEFORE the ark/fal inference below — else it
  // would be misrouted to fal.queue.status and fail). Polling HeyGen here means the
  // capture path, the video-status fallback, AND the background sweeper all handle it.
  const heygenKind = heygenKindFromModel(model);
  if (heygenKind) {
    const r = await getHeyGenStatus(requestId, heygenKind);
    if (r.status === "COMPLETED") return { status: "COMPLETED", videoUrl: r.videoUrl };
    if (r.status === "FAILED") return { status: "FAILED", error: r.error };
    return { status: "IN_PROGRESS" };
  }

  const provider = inferProvider(args.provider, requestId);

  if (provider === "ark") {
    const r = await getArkTask(requestId);
    return { status: r.status, videoUrl: r.videoUrl, error: r.error };
  }

  // fal path — needs a model id to address the queue.
  if (!model) return { status: "FAILED", error: "Missing model for fal status poll" };

  const status = (await fal.queue.status(model, { requestId, logs: false })) as {
    status: string;
    error?: string;
  };

  if (status.status === "COMPLETED") {
    const result = (await fal.queue.result(model, { requestId })) as {
      data: { video?: { url: string }; videos?: Array<{ url: string }> };
    };
    const videoUrl = result?.data?.video?.url || result?.data?.videos?.[0]?.url;
    if (!videoUrl) return { status: "COMPLETED", error: "Video completed but no URL found" };
    return { status: "COMPLETED", videoUrl };
  }
  if (status.status === "FAILED") {
    return { status: "FAILED", error: status.error || "Video generation failed" };
  }
  return { status: "IN_PROGRESS" };
}

/** Ark task ids start with "cgt-"; fal request ids are uuids. */
function inferProvider(provider: string | null | undefined, requestId: string): "ark" | "fal" {
  if (provider === "ark") return "ark";
  if (provider === "fal") return "fal";
  return requestId.startsWith("cgt-") ? "ark" : "fal";
}

/**
 * Capture one pending video asset: poll its provider and, on a terminal state,
 * persist (markDone) or refund+fail (markFailed). Returns the same
 * CaptureOutcome so callers (video-status) can shape their HTTP response from it.
 * Never throws — provider/DB errors are swallowed and reported as IN_PROGRESS so
 * the next poll/sweep retries (a transient error must not strand the job).
 */
export async function captureVideoAsset(asset: GeneratedAsset): Promise<CaptureOutcome> {
  // AI-clipping job rows are captured by /api/heygen/clip-status, NOT this sweeper:
  // the clip job lives at a different HeyGen endpoint (getAiClippingStatus), so
  // routing it through getHeyGenStatus here would mis-handle it. Stay pending.
  if (asset.model === HEYGEN_CLIP_MODEL) {
    return { status: "IN_PROGRESS", assetId: asset.id };
  }
  if (!asset.request_id) return { status: "IN_PROGRESS", assetId: asset.id };
  try {
    const outcome = await pollVideoProvider({
      requestId: asset.request_id,
      model: asset.model,
      provider: asset.provider,
    });

    const postProcessing = heygenKindFromModel(asset.model) === "lipsync" ? backgroundMeta(asset) : null;
    if (outcome.status === "COMPLETED" && outcome.videoUrl && postProcessing) {
      const processed = await advanceBackgroundProcessing(postProcessing, outcome.videoUrl);
      await updatePendingMeta(asset.id, { ...processed.meta });
      if (processed.status === "COMPLETED" && processed.videoUrl) {
        await markDone(asset.id, [processed.videoUrl]);
        return {
          status: "COMPLETED",
          videoUrl: processed.videoUrl,
          stage: processed.stage,
          assetId: asset.id,
          composition: processed.meta.composition,
          chromaKeyUrl: processed.meta.chromaKeyUrl,
        };
      }
      if (processed.status === "FAILED") {
        await markFailed(asset.id, processed.error || "背景处理失败");
        return {
          status: "FAILED",
          error: processed.error || "背景处理失败",
          stage: processed.stage,
          assetId: asset.id,
        };
      }
      return { status: "IN_PROGRESS", stage: processed.stage, assetId: asset.id };
    }

    if (outcome.status === "COMPLETED" && outcome.videoUrl) {
      await markDone(asset.id, [outcome.videoUrl]);
      return { ...outcome, assetId: asset.id };
    }

    if (outcome.status === "FAILED") {
      // Persist failure first; refund ONLY if this row actually flips (so the
      // client-poll and the sweeper can't both refund the same job).
      const flipped = await markFailed(asset.id, outcome.error || "Video generation failed");
      if (flipped) await refundForAsset(asset);
      return { ...outcome, assetId: asset.id };
    }

    // COMPLETED-but-no-url, or still IN_PROGRESS → leave pending, retry later.
    return { ...outcome, assetId: asset.id };
  } catch (err) {
    console.error("[generation-capture] captureVideoAsset error:", String(err));
    return { status: "IN_PROGRESS", error: String(err), assetId: asset.id };
  }
}

/**
 * Refund the charge recorded on an asset row, reconstructing the original charge
 * by its stored charge_ref so the capture path can refund the right user the
 * right amount with only the asset in hand. The refund's idempotency key is
 * `refund:<charge_ref>`, mirroring credit-guard's refund(); the stored
 * charge_reason is replayed verbatim so the ledger line reads consistently.
 * No-op when nothing was charged (cost 0, no user, or no ref — the credit-guard
 * degraded path).
 */
export async function refundForAsset(asset: GeneratedAsset): Promise<void> {
  // Refund MIRRORS the provider (Winston's decision). HeyGen — 口播数字人 image /
  // lipsync AND AI-clipping ("heygen-*") — does NOT refund us on a failed render,
  // so we must NOT credit the user back on a terminal-FAILED HeyGen job. Only the
  // submit-time refund (before HeyGen accepts the job, in /api/generate-video)
  // applies. Keyed on the RAW stored model prefix → no schema change. This is the
  // single chokepoint for terminal refunds (captureVideoAsset + /api/clip-status),
  // so the guard can't be bypassed. fal/ark are unaffected (no fal/ark model starts
  // with "heygen-") and keep refunding exactly as before.
  if ((asset.model || "").startsWith("heygen-")) return;
  if (!asset.user_id || !asset.charge_ref || !asset.cost || asset.cost <= 0) return;
  const reason = asset.charge_reason || "video";
  await refundCredits(asset.user_id, asset.cost, `refund:${reason}`, `refund:${asset.charge_ref}`);
}
