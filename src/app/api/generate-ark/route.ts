import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { fal } from "@fal-ai/client";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
} from "@/lib/credit-guard";
import { SEEDANCE_COST } from "@/lib/credit-costs";
import { getModelCost } from "@/lib/model-configs";
import { isAllowedImageHost } from "@/lib/fal-media";
import { createPending } from "@/lib/generated-assets";
import {
  submitArkTask,
  isArkEnabled,
  arkModelId,
  clampArkRatio,
  clampArkDuration,
} from "@/lib/ark-video";

export const maxDuration = 300;

fal.config({ credentials: process.env.FAL_KEY });

// ── fal SeedDance fallback ──────────────────────────────────────────────────
// Used ONLY when Ark is disabled (ARK_VIDEO_ENABLED off / no key), so today's
// SeedDance flow keeps producing a video via fal exactly as now.
// Source of truth for this fal path: src/app/api/generate-seeddance/route.ts
// (kept untouched as the safety anchor; this mirrors it deliberately).
const FAL_SEEDANCE_MODEL = "bytedance/seedance-2.0/reference-to-video";
const RATIO_TO_SEED: Record<string, string> = {
  "1:1": "1:1", "4:3": "4:3", "3:4": "3:4",
  "16:9": "16:9", "9:16": "9:16", "21:9": "21:9",
  "智能比例": "auto",
};
function toSeedDuration(seconds: number): string {
  if (seconds < 4 || seconds > 15) return "auto";
  return String(Math.round(seconds));
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { prompt, audioUrl, videoUrl, duration = 5, resolution = "720p", ratio = "9:16", promptPreview, context } = body;
    if (!prompt?.trim()) {
      return NextResponse.json({ error: "Prompt is required" }, { status: 400 });
    }

    // Normalize image inputs: the new unified body sends images[]; today's
    // frontend sends imageUrl/imageUrls. Accept all so this route works under
    // both — before and after frontend-dev wires the multimodal body.
    const images: string[] = (
      Array.isArray(body.images) && body.images.length
        ? body.images
        : Array.isArray(body.imageUrls) && body.imageUrls.length
          ? body.imageUrls
          : body.imageUrl
            ? [body.imageUrl]
            : []
    ).filter(Boolean);

    // SSRF guard: every caller-supplied reference URL (images + audio + video)
    // must be an https fal CDN host. Uploads already land on fal, so this is a
    // no-op for legitimate traffic and blocks arbitrary-host fetches.
    const refUrls = [
      ...images,
      ...(audioUrl ? [audioUrl] : []),
      ...(videoUrl ? [videoUrl] : []),
    ];
    for (const u of refUrls) {
      if (!isAllowedImageHost(u)) {
        return NextResponse.json({ error: `Disallowed reference URL host: ${u}` }, { status: 400 });
      }
    }

    // Charge once, before branching ark/fal. Insufficient → 402; submit fail → refund.
    // Explicit ref + admin-configurable cost so the persisted asset row can later
    // reconstruct/refund the exact charge from request_id alone (capture path).
    const userId = resolveUserId(req);
    const REASON = "seeddance-video";
    const chargeRef = randomUUID();
    const cost = await getModelCost("seeddance-video", SEEDANCE_COST);
    let charge;
    try {
      charge = await chargeForGeneration(userId, cost, REASON, chargeRef);
    } catch (e) {
      if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
      throw e;
    }
    const preview = (typeof promptPreview === "string" ? promptPreview : prompt).slice(0, 280);
    const ctx = typeof context === "string" ? context : "";

    // ── Ark enabled → submit to Volcengine Ark directly ──
    if (isArkEnabled()) {
      let taskId: string;
      try {
        taskId = await submitArkTask({
          prompt: prompt.slice(0, 2460),
          images,
          videoUrl,
          audioUrl,
          ratio: clampArkRatio(ratio),
          duration: clampArkDuration(duration),
          // Forward the user's resolution choice (480p/720p/1080p) to Ark — it's
          // a top-level field on the seedance-2.0 task. submitArkTask re-clamps.
          resolution,
          generateAudio: true,
        });
      } catch (e) {
        await charge.refund();
        throw e;
      }
      console.log("[generate-ark] ark task submitted:", taskId);
      // Persist a pending row so the result is captured server-side even if the
      // client never returns to poll (video-status / the boot sweeper finishes it).
      // Return its id so the client can markDone it with the final (overlaid) url.
      const asset = await createPending({
        userId, kind: "video", provider: "ark", requestId: taskId, model: arkModelId(),
        cost: charge.charged ? cost : 0, chargeRef: charge.charged ? chargeRef : null,
        chargeReason: REASON, promptPreview: preview, context: ctx,
      });
      return NextResponse.json({ requestId: taskId, model: arkModelId(), provider: "ark", assetId: asset?.id });
    }

    // ── Ark disabled → fall back to fal SeedDance (today's flow, unchanged) ──
    const aspectRatio = RATIO_TO_SEED[ratio] ?? "9:16";
    const input: Record<string, unknown> = {
      prompt: prompt.slice(0, 2460) + " No subtitles. No burned-in captions.",
      duration: toSeedDuration(duration),
      resolution,
      aspect_ratio: aspectRatio,
      generate_audio: true,
    };
    if (images.length) input.image_urls = images;

    let request_id: string;
    try {
      ({ request_id } = await fal.queue.submit(FAL_SEEDANCE_MODEL, { input }));
    } catch (e) {
      await charge.refund();
      throw e;
    }
    console.log("[generate-ark] fal fallback submitted:", request_id);
    const asset = await createPending({
      userId, kind: "video", provider: "fal", requestId: request_id, model: FAL_SEEDANCE_MODEL,
      cost: charge.charged ? cost : 0, chargeRef: charge.charged ? chargeRef : null,
      chargeReason: REASON, promptPreview: preview, context: ctx,
    });
    return NextResponse.json({ requestId: request_id, model: FAL_SEEDANCE_MODEL, provider: "fal", assetId: asset?.id });
  } catch (err) {
    console.error("[generate-ark] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
