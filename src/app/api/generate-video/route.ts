import { NextRequest, NextResponse } from "next/server";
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
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
} from "@/lib/credit-guard";
import { createPending } from "@/lib/generated-assets";
import { fitForLipsync, type FitAction } from "@/lib/media-fit";
import { safeErrorResponse } from "@/lib/client-error";
import { resolveInput, resolveInputs } from "@/lib/media-proxy";
import { sealVideoToken } from "@/lib/video-token";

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
}

export async function POST(req: NextRequest) {
  try {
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
      const userId = resolveUserId(req);
      const cost = heygenKind === "lipsync" ? HEYGEN_LIPSYNC_COST : HEYGEN_TALKING_AVATAR_COST;
      let charge;
      try {
        charge = await chargeForGeneration(userId, cost, `video-heygen-${heygenKind}`);
      } catch (e) {
        if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
        throw e;
      }

      // Lipsync auto-fit: preserve full cloned/TTS speech. If speech is shorter,
      // trim video; if speech is longer, extend video via freeze/slow/loop before
      // HeyGen sees it. Best-effort: on any ffmpeg error we fall back to originals.
      let lipVideoUrl = videoUrl as string;
      let lipAudioUrl = audioUrl as string;
      let fitTrimmed: "audio" | "video" | null = null;
      let fitAction: FitAction = null;
      if (heygenKind === "lipsync") {
        try {
          const fit = await fitForLipsync({ videoUrl: lipVideoUrl, audioUrl: lipAudioUrl, audioDurationMs, videoDurationMs });
          lipVideoUrl = fit.videoUrl;
          lipAudioUrl = fit.audioUrl;
          fitTrimmed = fit.trimmed;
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
        throw err;
      }

      const heygenModel = HEYGEN_MODEL[heygenKind];
      console.log("[generate-video] heygen submitted:", heygenModel, "id:", heygenId);

      // Persist a pending row so the COMPLETED render is captured + re-hosted into
      // the user's asset library — the raw HeyGen url is short-lived, and without a
      // row /api/video-status → captureVideoAsset has nothing to markDone. Mirrors
      // the fal video routes. NOTE: store the RAW model string ("heygen-image" /
      // "heygen-lipsync"), NOT the sealed token — heygenKindFromModel(asset.model)
      // routes the poll, and the no-refund guard reads the same field. provider is
      // null (HeyGen ≠ fal/ark; the poller keys off the model). chargeRef is left
      // null: per the mirror-the-provider policy a FAILED HeyGen render must NOT
      // refund the user (HeyGen doesn't refund us) — the guard lives in
      // refundForAsset; chargeRef:null is a second backstop. createPending is
      // fail-soft: null (DB down) just degrades to the pre-fix no-persistence flow,
      // never throws and never refunds.
      const asset = await createPending({
        userId,
        kind: "video",
        provider: null,
        requestId: heygenId,
        model: heygenModel,
        cost: charge.charged ? cost : 0,
        chargeRef: null,
        chargeReason: `video-heygen-${heygenKind}`,
        promptPreview: (prompt?.trim() || (heygenKind === "lipsync" ? "口播对口型" : "图片数字人")).slice(0, 280),
        context: "",
      });

      return NextResponse.json({
        requestId: heygenId,
        model: sealVideoToken(heygenModel, "fal"),
        kind: selected.kind,
        cost,
        assetId: asset?.id,
        trimmed: fitTrimmed, // legacy: "video" | null; "audio" kept only for old clients
        fitAction, // client shows a soft notice for freeze / slow / loop / trim
      });
    }

    const input = selected.buildInput();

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
    const userId = resolveUserId(req);
    let charge;
    try {
      charge = await chargeForGeneration(userId, selected.cost, `video-${selected.kind}`);
    } catch (e) {
      if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
      throw e;
    }

    let submitModel = selected.model;
    let request_id: string;
    try {
      try {
        const res = await fal.queue.submit(submitModel, {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          input: input as any,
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
          const res = await fal.queue.submit(submitModel, {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            input: input as any,
          });
          request_id = res.request_id;
        } else {
          throw err;
        }
      }
    } catch (err) {
      await charge.refund();
      throw err;
    }

    console.log("[generate-video] submitted, request_id:", request_id, "model:", submitModel);

    return NextResponse.json({
      requestId: request_id,
      model: sealVideoToken(submitModel, "fal"),
      kind: selected.kind,
      cost: selected.cost,
    });
  } catch (err) {
    console.error("[generate-video] error:", err);
    return safeErrorResponse(err);
  }
}
