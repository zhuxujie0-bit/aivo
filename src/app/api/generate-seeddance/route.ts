import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
} from "@/lib/credit-guard";
import { SEEDANCE_COST } from "@/lib/credit-costs";
import { getModelCost } from "@/lib/model-configs";

export const maxDuration = 300;

fal.config({ credentials: process.env.FAL_KEY });

const MODEL = "bytedance/seedance-2.0/reference-to-video";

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
    const { prompt, imageUrl, imageUrls, duration = 5, resolution = "720p", ratio = "9:16" } = await req.json();
    if (!prompt?.trim()) {
      return NextResponse.json({ error: "Prompt is required" }, { status: 400 });
    }

    const aspectRatio = RATIO_TO_SEED[ratio] ?? "9:16";
    const input: Record<string, unknown> = {
      prompt: prompt.slice(0, 2460) + " No subtitles. No burned-in captions.",
      duration: toSeedDuration(duration),
      resolution,
      aspect_ratio: aspectRatio,
      generate_audio: true,
    };
    if (imageUrls?.length) input.image_urls = imageUrls;
    else if (imageUrl) input.image_urls = [imageUrl];

    // 扣费（提交前）。余额不足 → 402；提交失败 → 退款。
    const userId = resolveUserId(req);
    let charge;
    try {
      charge = await chargeForGeneration(userId, await getModelCost("seeddance-video", SEEDANCE_COST), "seeddance-video");
    } catch (e) {
      if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
      throw e;
    }

    let request_id: string;
    try {
      // Submit to queue — returns immediately with a request_id
      ({ request_id } = await fal.queue.submit(MODEL, { input }));
    } catch (e) {
      await charge.refund();
      throw e;
    }
    console.log("[seeddance] submitted, request_id:", request_id);

    return NextResponse.json({ requestId: request_id, model: MODEL });
  } catch (err) {
    console.error("[seeddance] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
