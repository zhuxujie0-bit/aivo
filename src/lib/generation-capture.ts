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
import { randomUUID } from "node:crypto";
import { getArkTask, type NormalizedStatus } from "@/lib/ark-video";
import {
  claimPendingAssetLease,
  completeAssetAndRenderJobWithLease,
  failAssetAndRenderJobWithLease,
  releasePendingAssetLease,
  updatePendingMetaWithLease,
  type GeneratedAsset,
} from "@/lib/generated-assets";
import { getHeyGenStatus, heygenKindFromModel, HEYGEN_CLIP_MODEL } from "@/lib/heygen";
import { refundEffectiveCredits } from "@/lib/enterprise-credits";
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

const captureInFlight = new Map<string, Promise<CaptureOutcome>>();
const LOCAL_CLIP_MODEL = "local-smart-clip-pack";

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
  const existing = captureInFlight.get(asset.id);
  if (existing) return existing;

  const current = captureVideoAssetInternal(asset).finally(() => {
    captureInFlight.delete(asset.id);
  });
  captureInFlight.set(asset.id, current);
  return current;
}

async function captureVideoAssetInternal(asset: GeneratedAsset): Promise<CaptureOutcome> {
  // AI-clipping job rows are captured by /api/heygen/clip-status, NOT this sweeper:
  // the clip job lives at a different HeyGen endpoint (getAiClippingStatus), so
  // routing it through getHeyGenStatus here would mis-handle it. Stay pending.
  if (asset.model === HEYGEN_CLIP_MODEL || asset.model === LOCAL_CLIP_MODEL) {
    return { status: "IN_PROGRESS", assetId: asset.id };
  }
  if (!asset.request_id) return { status: "IN_PROGRESS", assetId: asset.id };
  const leaseId = randomUUID();
  const leasedAsset = await claimPendingAssetLease(asset.id, leaseId);
  if (!leasedAsset) {
    return { status: "IN_PROGRESS", assetId: asset.id };
  }
  try {
    const postProcessing = heygenKindFromModel(leasedAsset.model) === "lipsync"
      ? backgroundMeta(leasedAsset)
      : null;
    // Once HeyGen returns a raw clip, background retries must resume from that
    // known source rather than submit or poll another paid HeyGen request.
    const savedLipsyncVideoUrl = typeof postProcessing?.lipsyncVideoUrl === "string"
      ? postProcessing.lipsyncVideoUrl
      : null;
    const outcome = savedLipsyncVideoUrl
      ? { status: "COMPLETED" as const, videoUrl: savedLipsyncVideoUrl }
      : await pollVideoProvider({
          requestId: leasedAsset.request_id!,
          model: leasedAsset.model,
          provider: leasedAsset.provider,
        });
    if (outcome.status === "COMPLETED" && outcome.videoUrl && postProcessing) {
      const processed = await advanceBackgroundProcessing(
        { ...postProcessing, lipsyncVideoUrl: outcome.videoUrl },
        outcome.videoUrl,
      );
      const metadataSaved = await updatePendingMetaWithLease(
        leasedAsset.id,
        leaseId,
        { ...processed.meta },
      );
      if (!metadataSaved) {
        await releasePendingAssetLease(leasedAsset.id, leaseId);
        return { status: "IN_PROGRESS", stage: processed.stage, assetId: leasedAsset.id };
      }
      if (processed.status === "COMPLETED" && processed.videoUrl) {
        const completed = await completeAssetAndRenderJobWithLease(
          leasedAsset.id,
          leaseId,
          [processed.videoUrl],
          { ...processed.meta },
        );
        if (!completed) {
          await releasePendingAssetLease(leasedAsset.id, leaseId);
          return { status: "IN_PROGRESS", stage: processed.stage, assetId: leasedAsset.id };
        }
        return {
          status: "COMPLETED",
          videoUrl: completed.urls[0] || processed.videoUrl,
          stage: processed.stage,
          assetId: leasedAsset.id,
          composition: completed.meta.composition as BackgroundProcessingMeta["composition"],
          chromaKeyUrl: typeof completed.meta.chromaKeyUrl === "string"
            ? completed.meta.chromaKeyUrl
            : processed.meta.chromaKeyUrl,
        };
      }
      if (processed.status === "FAILED") {
        const failure = processed.error || "背景处理失败";
        if (!await refundForAsset(leasedAsset)) {
          await releasePendingAssetLease(leasedAsset.id, leaseId);
          return {
            status: "IN_PROGRESS",
            error: "refund pending",
            stage: processed.stage,
            assetId: leasedAsset.id,
          };
        }
        const failed = await failAssetAndRenderJobWithLease(leasedAsset.id, leaseId, failure);
        if (!failed) {
          await releasePendingAssetLease(leasedAsset.id, leaseId);
          return {
            status: "IN_PROGRESS",
            error: "failure persistence pending",
            stage: processed.stage,
            assetId: leasedAsset.id,
          };
        }
        return {
          status: "FAILED",
          error: failure,
          stage: processed.stage,
          assetId: leasedAsset.id,
        };
      }
      await releasePendingAssetLease(leasedAsset.id, leaseId);
      return { status: "IN_PROGRESS", stage: processed.stage, assetId: leasedAsset.id };
    }

    if (outcome.status === "COMPLETED" && outcome.videoUrl) {
      const completed = await completeAssetAndRenderJobWithLease(
        leasedAsset.id,
        leaseId,
        [outcome.videoUrl],
      );
      if (!completed) {
        await releasePendingAssetLease(leasedAsset.id, leaseId);
        return { status: "IN_PROGRESS", assetId: leasedAsset.id };
      }
      return { ...outcome, videoUrl: completed.urls[0] || outcome.videoUrl, assetId: leasedAsset.id };
    }

    if (outcome.status === "COMPLETED" && !outcome.videoUrl) {
      const failure = outcome.error || "Video completed but no URL found";
      if (!await refundForAsset(leasedAsset)) {
        await releasePendingAssetLease(leasedAsset.id, leaseId);
        return { status: "IN_PROGRESS", error: "refund pending", assetId: leasedAsset.id };
      }
      const failed = await failAssetAndRenderJobWithLease(leasedAsset.id, leaseId, failure);
      if (!failed) {
        await releasePendingAssetLease(leasedAsset.id, leaseId);
        return { status: "IN_PROGRESS", error: "failure persistence pending", assetId: leasedAsset.id };
      }
      return { status: "FAILED", error: failure, assetId: leasedAsset.id };
    }

    if (outcome.status === "FAILED") {
      // Refund first while the row remains retryable. The ledger refund is
      // idempotent, so concurrent capture attempts cannot double-credit.
      if (!await refundForAsset(leasedAsset)) {
        await releasePendingAssetLease(leasedAsset.id, leaseId);
        return { status: "IN_PROGRESS", error: "refund pending", assetId: leasedAsset.id };
      }
      const flipped = await failAssetAndRenderJobWithLease(
        leasedAsset.id,
        leaseId,
        outcome.error || "Video generation failed",
      );
      if (!flipped) {
        await releasePendingAssetLease(leasedAsset.id, leaseId);
        return { status: "IN_PROGRESS", error: "failure persistence pending", assetId: leasedAsset.id };
      }
      return { ...outcome, assetId: leasedAsset.id };
    }

    await releasePendingAssetLease(leasedAsset.id, leaseId);
    return { ...outcome, assetId: leasedAsset.id };
  } catch (err) {
    console.error("[generation-capture] captureVideoAsset error:", String(err));
    await releasePendingAssetLease(leasedAsset.id, leaseId);
    return { status: "IN_PROGRESS", error: String(err), assetId: leasedAsset.id };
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
export async function refundForAsset(asset: GeneratedAsset): Promise<boolean> {
  // Refund MIRRORS the provider (Winston's decision). HeyGen — 口播数字人 image /
  // lipsync AND AI-clipping ("heygen-*") — does NOT refund us on a failed render,
  // so we must NOT credit the user back on a terminal-FAILED HeyGen job. Only the
  // submit-time refund (before HeyGen accepts the job, in /api/generate-video)
  // applies. Keyed on the RAW stored model prefix → no schema change. This is the
  // single chokepoint for terminal refunds (captureVideoAsset + /api/clip-status),
  // so the guard can't be bypassed. fal/ark are unaffected (no fal/ark model starts
  // with "heygen-") and keep refunding exactly as before.
  if ((asset.model || "").startsWith("heygen-")) return true;
  if (!asset.user_id || !asset.charge_ref || !asset.cost || asset.cost <= 0) return true;
  const reason = asset.charge_reason || "video";
  return (await refundEffectiveCredits(
    asset.user_id,
    asset.cost,
    `refund:${reason}`,
    `refund:${asset.charge_ref}`,
    asset.charge_ref,
  )) !== null;
}
