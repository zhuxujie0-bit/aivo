import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
} from "@/lib/credit-guard";
import { VEO3_COST } from "@/lib/credit-costs";
import { getModelCost } from "@/lib/model-configs";

export const maxDuration = 300;

fal.config({ credentials: process.env.FAL_KEY });

const VEO3_TEXT_TO_VIDEO = "fal-ai/veo3.1";
const VEO3_IMAGE_TO_VIDEO = "fal-ai/veo3.1/image-to-video";

// Veo 3 only supports 16:9 and 9:16
const RATIO_TO_VEO: Record<string, string> = {
  "16:9": "16:9", "9:16": "9:16",
  "1:1": "9:16", "4:3": "16:9", "3:4": "9:16",
  "21:9": "16:9", "智能比例": "9:16",
};

// Veo 3 durations: 4s, 6s, 8s
function toVeoDuration(seconds: number): "4s" | "6s" | "8s" {
  if (seconds <= 4) return "4s";
  if (seconds <= 6) return "6s";
  return "8s";
}

export async function POST(req: NextRequest) {
  try {
    const { prompt, imageUrl, duration = 8, ratio = "9:16", resolution = "720p" } = await req.json();
    if (!prompt?.trim()) {
      return NextResponse.json({ error: "Prompt is required" }, { status: 400 });
    }

    const aspectRatio = RATIO_TO_VEO[ratio] ?? "9:16";
    const model = imageUrl ? VEO3_IMAGE_TO_VIDEO : VEO3_TEXT_TO_VIDEO;
    const input: Record<string, unknown> = {
      prompt: prompt.slice(0, 4000),
      aspect_ratio: aspectRatio,
      duration: toVeoDuration(duration),
      resolution: resolution === "1080p" ? "1080p" : "720p",
      generate_audio: true,
    };
    if (imageUrl) input.image_url = imageUrl;

    console.log("[veo3] submitting to:", model, JSON.stringify({ ...input, prompt: input.prompt?.toString().slice(0, 80) }));

    // 扣费（提交前）。余额不足 → 402；提交失败 → 退款。
    const userId = resolveUserId(req);
    let charge;
    try {
      charge = await chargeForGeneration(userId, await getModelCost("veo3-video", VEO3_COST), "veo3-video");
    } catch (e) {
      if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
      throw e;
    }

    let request_id: string;
    try {
      // Submit to queue — returns immediately with a request_id
      ({ request_id } = await fal.queue.submit(model, {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        input: input as any,
      }));
    } catch (e) {
      await charge.refund();
      throw e;
    }

    console.log("[veo3] submitted, request_id:", request_id);
    return NextResponse.json({ requestId: request_id, model });
  } catch (err) {
    console.error("[veo3] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
