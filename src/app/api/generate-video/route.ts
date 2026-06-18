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

fal.config({ credentials: process.env.FAL_KEY });

// Default 5s / 720p keeps async submit well under Vercel's 60s cap — we only
// submit to the fal queue here and return a requestId; polling happens via the
// generic /api/video-status route.
export const maxDuration = 60;

interface GenerateVideoBody {
  prompt?: string;
  images?: string[];
  audioUrl?: string;
  videoUrl?: string;
  model?: string; // 'auto' | explicit fal id | 'kling-elements'
  ratio?: string;
  duration?: number;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as GenerateVideoBody;
    const { prompt, images = [], audioUrl, videoUrl, model = "auto", ratio, duration = 5 } = body;

    const cleanImages = (Array.isArray(images) ? images : []).filter(
      (u): u is string => typeof u === "string" && u.length > 0
    );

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

      let heygenId: string;
      try {
        heygenId =
          heygenKind === "lipsync"
            ? await submitLipsync({ videoUrl: videoUrl as string, audioUrl: audioUrl as string })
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
      return NextResponse.json({
        requestId: heygenId,
        model: heygenModel,
        kind: selected.kind,
        cost,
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
      model: submitModel,
      kind: selected.kind,
      cost: selected.cost,
    });
  } catch (err) {
    console.error("[generate-video] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
