import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { fal } from "@fal-ai/client";
import { isAllowedImageHost, selectVideoModel } from "@/lib/fal-media";
import {
  submitImageToVideo,
  submitLipsync,
  HEYGEN_MODEL,
  HEYGEN_TALKING_AVATAR_COST,
  HEYGEN_LIPSYNC_COST,
  type HeyGenKind,
} from "@/lib/heygen";
import {
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
} from "@/lib/credit-guard";
import {
  bindPendingRequest,
  createOrFindPending,
  failReservedAssetAndReleaseRenderClaim,
  markFailed,
  type GeneratedAsset,
} from "@/lib/generated-assets";
import { parseSpokespersonBackground } from "@/lib/spokesperson-background";
import { fitForLipsync, type FitAction } from "@/lib/media-fit";
import { safeErrorResponse } from "@/lib/client-error";
import { resolveInput, resolveInputs } from "@/lib/media-proxy";
import { sealVideoToken } from "@/lib/video-token";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";
import {
  claimRenderJob,
  getJob,
  patchJob,
  releaseRenderClaim,
} from "@/lib/spokesperson-jobs";
import { persistProviderResultWithRetry } from "@/lib/provider-persistence";
import { buildVideoProviderCallbackUrl } from "@/lib/video-provider-callback";

fal.config({ credentials: process.env.FAL_KEY });

// We only submit to the queue here (returns a requestId; polling is via
// /api/video-status). The lipsync path may first auto-fit durations with ffmpeg
// (trim + re-host), so allow extra headroom — Contabo has no 60s function cap.
export const maxDuration = 120;

interface GenerateVideoBody {
  prompt?: string;
  images?: string[];
  audioUrl?: string;
  videoUrl?: string;
  model?: string; // 'auto' | explicit fal id | 'kling-elements'
  ratio?: string;
  duration?: number;
  audioDurationMs?: number; // hint from TTS so lipsync auto-fit can skip an audio probe
  videoDurationMs?: number; // hint from the client's in-browser clip probe (server can't read fal mp4 reliably)
  background?: unknown;
  jobId?: string;
  renderAttemptId?: string;
  requestKey?: string;
  promptPreview?: string;
  context?: string;
}

function renderChargeRef(userId: string, jobId: string, renderAttemptId: string): string {
  const digest = createHash("sha256")
    .update(`${userId}:${jobId}:${renderAttemptId}`)
    .digest("hex")
    .slice(0, 48);
  return `spokesperson-render:${digest}`;
}

function videoChargeRef(userId: string, requestKey: string, kind: string): string {
  const digest = createHash("sha256")
    .update(`${userId}:${requestKey}:${kind}`)
    .digest("hex")
    .slice(0, 48);
  return `video:${kind}:${digest}`;
}

async function reserveVideoAsset(args: {
  userId: string;
  cost: number;
  chargeRef: string;
  chargeReason: string;
  promptPreview: string;
  context?: string;
  meta?: Record<string, unknown>;
}): Promise<{ asset: GeneratedAsset; created: boolean } | null> {
  return createOrFindPending({
    userId: args.userId,
    kind: "video",
    provider: null,
    requestId: null,
    model: null,
    cost: args.cost,
    chargeRef: args.chargeRef,
    chargeReason: args.chargeReason,
    promptPreview: args.promptPreview,
    context: args.context ?? "",
    meta: args.meta,
  });
}

async function bindVideoAssetWithRetry(
  assetId: string,
  userId: string,
  patch: Parameters<typeof bindPendingRequest>[2],
  attempts?: number,
): Promise<GeneratedAsset | null> {
  return persistProviderResultWithRetry(
    () => bindPendingRequest(assetId, userId, patch),
    attempts,
  );
}

function resolveBackgroundInput(input: unknown): unknown {
  if (!input || typeof input !== "object" || Array.isArray(input)) return input;
  const value = input as Record<string, unknown>;
  return typeof value.url === "string" ? { ...value, url: resolveInput(value.url) } : value;
}

export async function POST(req: NextRequest) {
  try {
    const session = await resolveActiveUserSession(req);
    if (!session.ok || !session.userId) return inactiveSessionResponse(session);
    const userId = session.userId;
    const body = (await req.json()) as GenerateVideoBody;
    const { prompt, images = [], model = "auto", ratio, duration = 5, audioDurationMs, videoDurationMs } = body;
    // Client may send back proxied /api/m/… urls → unseal to REAL provider urls
    // BEFORE the SSRF allowlist check + provider submit below.
    const audioUrl = resolveInput(body.audioUrl) || undefined;
    const videoUrl = resolveInput(body.videoUrl) || undefined;

    const cleanImages = resolveInputs(Array.isArray(images) ? images : []);

    // SSRF guard — every caller-supplied url must be a fal CDN host.
    const allUrls = [...cleanImages, audioUrl, videoUrl].filter(
      (u): u is string => typeof u === "string" && u.length > 0
    );
    for (const u of allUrls) {
      if (!isAllowedImageHost(u)) {
        return NextResponse.json({ error: `url host not allowed: ${u}` }, { status: 400 });
      }
    }

    // Must have at least one input: prompt, image, audio, or video.
    const hasAnyInput = !!prompt?.trim() || cleanImages.length > 0 || !!audioUrl || !!videoUrl;
    if (!hasAnyInput) {
      return NextResponse.json(
        { error: "At least one of prompt / images / audioUrl / videoUrl is required" },
        { status: 400 }
      );
    }

    const selected = selectVideoModel({
      prompt,
      images: cleanImages,
      audioUrl,
      videoUrl,
      model,
      ratio,
      duration,
    });

    // ── HeyGen provider ──────────────────────────────────────────────────────
    // The two 口播数字人 (avatar) paths route to HeyGen instead of fal:
    //   talkingAvatar (1 image + audio) → HeyGen Image-to-Video
    //   lipsync       (video   + audio) → HeyGen Lipsync
    // The urls were already SSRF-checked above and are public fal-CDN https, so
    // HeyGen fetches them directly. Async like fal — returns an id polled by
    // /api/video-status (model "heygen-*" selects the HeyGen branch there).
    const heygenKind: HeyGenKind | null =
      selected.kind === "talkingAvatar" ? "image" : selected.kind === "lipsync" ? "lipsync" : null;

    if (heygenKind) {
      const spokespersonBackground = heygenKind === "lipsync"
        ? parseSpokespersonBackground(resolveBackgroundInput(body.background))
        : { mode: "original" } as const;
      const cost = heygenKind === "lipsync" ? HEYGEN_LIPSYNC_COST : HEYGEN_TALKING_AVATAR_COST;
      const jobId = body.jobId?.trim() || "";
      const renderAttemptId = body.renderAttemptId?.trim() || "";
      const requestKey = heygenKind === "lipsync"
        ? renderAttemptId
        : body.requestKey?.trim() || "";
      let chargeRef = "";

      if (heygenKind === "lipsync") {
        if (!jobId || !renderAttemptId) {
          return NextResponse.json(
            { error: "jobId and renderAttemptId are required" },
            { status: 400 },
          );
        }
        const existingJob = await getJob(jobId, userId);
        if (!existingJob) {
          return NextResponse.json({ error: "spokesperson job not found" }, { status: 404 });
        }
        if (
          existingJob.status === "rendering"
          && existingJob.outputs.falRequestId
          && existingJob.outputs.falModel
        ) {
          const existingRequestId = String(existingJob.outputs.falRequestId);
          const existingModel = String(existingJob.outputs.falModel);
          const existingAssetId = typeof existingJob.outputs.renderAssetId === "string"
            ? existingJob.outputs.renderAssetId
            : "";
          if (existingAssetId) {
            await bindVideoAssetWithRetry(existingAssetId, userId, {
              requestId: existingRequestId,
              model: existingModel,
              provider: "heygen",
              chargeReason: `video-heygen-${heygenKind}`,
              meta: {
                spokespersonBackground,
                backgroundStage: "lipsync",
                renderAttemptId: typeof existingJob.outputs.renderAttemptId === "string"
                  ? existingJob.outputs.renderAttemptId
                  : renderAttemptId,
              },
            });
          }
          return NextResponse.json({
            requestId: existingRequestId,
            model: sealVideoToken(existingModel, "heygen", {
              spokespersonBackground,
              requestId: existingRequestId,
              userId,
              assetId: existingAssetId || undefined,
            }),
            kind: selected.kind,
            cost: 0,
            assetId: existingAssetId || undefined,
            fitAction: null,
          });
        }

        const ownedClip = resolveInput(
          typeof existingJob.inputs.clipUrl === "string"
            ? existingJob.inputs.clipUrl
            : undefined,
        );
        const ownedAudio = resolveInput(
          typeof existingJob.outputs.audioUrl === "string"
            ? existingJob.outputs.audioUrl
            : undefined,
        );
        if (ownedClip !== videoUrl || ownedAudio !== audioUrl) {
          return NextResponse.json(
            { error: "render inputs do not belong to this spokesperson job" },
            { status: 403 },
          );
        }

        const claimed = await claimRenderJob(jobId, userId, renderAttemptId);
        if (!claimed) {
          return NextResponse.json(
            { error: "render is already being submitted" },
            { status: 409 },
          );
        }
        chargeRef = renderChargeRef(userId, jobId, renderAttemptId);
      } else {
        if (!requestKey) {
          return NextResponse.json({ error: "requestKey is required" }, { status: 400 });
        }
        chargeRef = videoChargeRef(userId, requestKey, `heygen-${heygenKind}`);
      }

      const reservation = await reserveVideoAsset({
        userId,
        cost,
        chargeRef,
        chargeReason: `video-heygen-${heygenKind}`,
        promptPreview: (prompt?.trim() || (heygenKind === "lipsync" ? "口播对口型" : "图片数字人")).slice(0, 280),
        meta: {
          spokespersonBackground,
          backgroundStage: "lipsync",
          ...(renderAttemptId ? { renderAttemptId } : {}),
        },
      });
      if (!reservation) {
        if (heygenKind === "lipsync") {
          await releaseRenderClaim(jobId, userId, renderAttemptId, "render asset reservation failed");
        }
        return NextResponse.json(
          { error: "render persistence is temporarily unavailable" },
          { status: 503 },
        );
      }
      const reservedAsset = reservation.asset;
      if (!reservation.created) {
        if (reservedAsset.request_id && reservedAsset.model) {
          return NextResponse.json({
            requestId: reservedAsset.request_id,
            model: sealVideoToken(reservedAsset.model, reservedAsset.provider, {
              spokespersonBackground,
              requestId: reservedAsset.request_id,
              userId,
              assetId: reservedAsset.id,
            }),
            kind: selected.kind,
            cost: 0,
            assetId: reservedAsset.id,
            fitAction: null,
          });
        }
        return NextResponse.json(
          { error: "render is already being submitted" },
          { status: 409 },
        );
      }

      if (heygenKind === "lipsync") {
        const linked = await persistProviderResultWithRetry(() =>
          patchJob(jobId, userId, {
            outputs: { renderAssetId: reservedAsset.id, renderAttemptId },
          }),
        );
        if (!linked) {
          await persistProviderResultWithRetry(() =>
            failReservedAssetAndReleaseRenderClaim(
              reservedAsset.id,
              userId,
              jobId,
              renderAttemptId,
              "render job link failed",
            ),
          );
          return NextResponse.json(
            { error: "render persistence is temporarily unavailable" },
            { status: 503 },
          );
        }
      }

      let charge;
      try {
        charge = await chargeForGeneration(
          userId,
          cost,
          `video-heygen-${heygenKind}`,
          chargeRef,
        );
      } catch (e) {
        if (heygenKind === "lipsync") {
          await persistProviderResultWithRetry(() =>
            failReservedAssetAndReleaseRenderClaim(
              reservedAsset.id,
              userId,
              jobId,
              renderAttemptId,
              String(e),
            ),
          );
        } else {
          await markFailed(reservedAsset.id, String(e));
        }
        if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
        throw e;
      }

      // Lipsync auto-fit: HeyGen rejects audio/video durations that differ by >15%.
      // The TTS audio is authoritative: loop a short clip or trim only a long clip
      // (ffmpeg, re-hosted). Best-effort: on failure use the original URLs.
      let lipVideoUrl = videoUrl as string;
      let lipAudioUrl = audioUrl as string;
      let fitAction: FitAction = null;
      if (heygenKind === "lipsync") {
        try {
          const fit = await fitForLipsync({ videoUrl: lipVideoUrl, audioUrl: lipAudioUrl, audioDurationMs, videoDurationMs });
          lipVideoUrl = fit.videoUrl;
          lipAudioUrl = fit.audioUrl;
          fitAction = fit.fitAction;
          console.log(
            "[generate-video] lipsync fit:",
            `audio=${fit.audioSec?.toFixed(2) ?? "?"}s video=${fit.videoSec?.toFixed(2) ?? "?"}s`,
            fit.fitAction ? `→ ${fit.fitAction} to ${fit.targetSec?.toFixed(2)}s` : "→ already matched / unread, no fit",
          );
        } catch (e) {
          console.error("[generate-video] lipsync auto-fit failed, using originals:", String(e));
        }
      }

      let heygenId: string;
      try {
        heygenId =
          heygenKind === "lipsync"
            ? await submitLipsync({ videoUrl: lipVideoUrl, audioUrl: lipAudioUrl })
            : await submitImageToVideo({
                imageUrl: cleanImages[0],
                audioUrl: audioUrl as string,
                ratio,
              });
      } catch (err) {
        await charge.refund();
        if (heygenKind === "lipsync") {
          await persistProviderResultWithRetry(() =>
            failReservedAssetAndReleaseRenderClaim(
              reservedAsset.id,
              userId,
              jobId,
              renderAttemptId,
              String(err),
            ),
          );
        } else if (reservedAsset) {
          await markFailed(reservedAsset.id, String(err));
        }
        throw err;
      }

      const heygenModel = HEYGEN_MODEL[heygenKind];
      console.log("[generate-video] heygen submitted:", heygenModel, "id:", heygenId);
      const asset = await bindVideoAssetWithRetry(reservedAsset.id, userId, {
        requestId: heygenId,
        model: heygenModel,
        provider: "heygen",
        cost: charge.charged ? cost : 0,
        chargeRef,
        chargeReason: `video-heygen-${heygenKind}`,
        meta: {
          spokespersonBackground,
          backgroundStage: "lipsync",
          ...(renderAttemptId ? { renderAttemptId } : {}),
        },
      }, 8);

      const renderJob = heygenKind === "lipsync"
        ? await persistProviderResultWithRetry(
            () => patchJob(jobId, userId, {
              status: "rendering",
              stage: "rendering",
              error: null,
              outputs: {
                falRequestId: heygenId,
                falModel: heygenModel,
                renderAttemptId,
                renderAssetId: reservedAsset.id,
              },
              creditsDelta: charge.charged ? cost : 0,
              creditsRef: chargeRef,
            }),
            8,
          )
        : null;
      const persisted = Boolean(asset) || Boolean(renderJob);
      if (!persisted) {
        await charge.refund();
        if (heygenKind === "lipsync") {
          await persistProviderResultWithRetry(() =>
            failReservedAssetAndReleaseRenderClaim(
              reservedAsset.id,
              userId,
              jobId,
              renderAttemptId,
              "HeyGen accepted the render but the task could not be persisted",
            ),
          );
        } else {
          await markFailed(
            reservedAsset.id,
            "HeyGen accepted the render but the task could not be persisted",
          );
        }
        return NextResponse.json(
          { error: "render was accepted but could not be saved; credits have been restored" },
          { status: 503 },
        );
      }
      return NextResponse.json({
        requestId: heygenId,
        model: sealVideoToken(heygenModel, "heygen", {
          spokespersonBackground,
          requestId: heygenId,
          userId,
          assetId: reservedAsset.id,
        }),
        kind: selected.kind,
        cost: charge.charged ? cost : 0,
        assetId: reservedAsset.id,
        fitAction, // client shows a soft duration notice
      });
    }

    const input = selected.buildInput();
    const requestKey = body.requestKey?.trim() || "";
    if (!requestKey) {
      return NextResponse.json({ error: "requestKey is required" }, { status: 400 });
    }
    const chargeRef = videoChargeRef(userId, requestKey, selected.kind);
    const chargeReason = `video-${selected.kind}`;
    const reservation = await reserveVideoAsset({
      userId,
      cost: selected.cost,
      chargeRef,
      chargeReason,
      promptPreview: (body.promptPreview || prompt?.trim() || selected.kind).slice(0, 280),
      context: body.context?.slice(0, 500) || "",
    });
    if (!reservation) {
      return NextResponse.json(
        { error: "render persistence is temporarily unavailable" },
        { status: 503 },
      );
    }
    const reservedAsset = reservation.asset;
    if (!reservation.created) {
      if (reservedAsset.request_id && reservedAsset.model) {
        return NextResponse.json({
          requestId: reservedAsset.request_id,
          model: sealVideoToken(reservedAsset.model, reservedAsset.provider, {
            requestId: reservedAsset.request_id,
            userId,
            assetId: reservedAsset.id,
          }),
          kind: selected.kind,
          cost: 0,
          assetId: reservedAsset.id,
        });
      }
      return NextResponse.json(
        { error: "render is already being submitted" },
        { status: 409 },
      );
    }

    console.log(
      "[generate-video] submitting:",
      selected.model,
      "kind=",
      selected.kind,
      "cost=",
      selected.cost,
      JSON.stringify({
        ...input,
        prompt: typeof input.prompt === "string" ? input.prompt.slice(0, 60) : undefined,
      })
    );

    // 扣费（提交前）。成本由 selectVideoModel 决定（与路由档位一致）。
    // 余额不足 → 402；提交失败（含 fallback 也失败）→ 退款。
    let charge;
    try {
      charge = await chargeForGeneration(userId, selected.cost, chargeReason, chargeRef);
    } catch (e) {
      await markFailed(reservedAsset.id, String(e));
      if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
      throw e;
    }

    let submitModel = selected.model;
    let request_id: string;
    try {
      try {
        const webhookUrl = buildVideoProviderCallbackUrl({
          assetId: reservedAsset.id,
          userId,
          model: submitModel,
          cost: charge.charged ? selected.cost : 0,
          chargeRef,
          chargeReason,
        });
        const res = await fal.queue.submit(submitModel, {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          input: input as any,
          webhookUrl,
        });
        request_id = res.request_id;
      } catch (err) {
        // Talking-avatar fal id wasn't 100% verifiable — fall back defensively.
        if (selected.fallbackModel) {
          console.warn(
            "[generate-video] primary model failed, trying fallback:",
            selected.fallbackModel,
            String(err)
          );
          submitModel = selected.fallbackModel;
          const webhookUrl = buildVideoProviderCallbackUrl({
            assetId: reservedAsset.id,
            userId,
            model: submitModel,
            cost: charge.charged ? selected.cost : 0,
            chargeRef,
            chargeReason,
          });
          const res = await fal.queue.submit(submitModel, {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            input: input as any,
            webhookUrl,
          });
          request_id = res.request_id;
        } else {
          throw err;
        }
      }
    } catch (err) {
      await charge.refund();
      await markFailed(reservedAsset.id, String(err));
      throw err;
    }

    console.log("[generate-video] submitted, request_id:", request_id, "model:", submitModel);
    const asset = await bindVideoAssetWithRetry(reservedAsset.id, userId, {
      requestId: request_id,
      model: submitModel,
      provider: "fal",
      cost: charge.charged ? selected.cost : 0,
      chargeRef,
      chargeReason,
    });
    return NextResponse.json({
      requestId: request_id,
      model: sealVideoToken(submitModel, "fal", {
        requestId: request_id,
        userId,
        assetId: reservedAsset.id,
      }),
      kind: selected.kind,
      cost: charge.charged ? selected.cost : 0,
      assetId: reservedAsset.id,
      persistencePending: !asset,
    });
  } catch (err) {
    console.error("[generate-video] error:", err);
    return safeErrorResponse(err);
  }
}
