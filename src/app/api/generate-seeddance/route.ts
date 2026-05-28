import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";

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

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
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

    // Step 1: submit to queue — returns immediately with a request_id
    const { request_id } = await fal.queue.submit(MODEL, { input });
    console.log("[seeddance] submitted, request_id:", request_id);

    // Step 2: poll status with retry tolerance — transient gateway errors don't kill the job
    let consecutiveErrors = 0;
    for (let i = 0; i < 110; i++) {
      await sleep(5000);
      let status: { status: string; error?: string };
      try {
        status = await fal.queue.status(MODEL, { requestId: request_id, logs: true }) as { status: string; error?: string };
        consecutiveErrors = 0;
      } catch (pollErr) {
        consecutiveErrors++;
        console.warn(`[seeddance] poll error (${consecutiveErrors}/3):`, pollErr);
        if (consecutiveErrors >= 3) throw pollErr;
        continue;
      }

      console.log("[seeddance] status:", status.status);

      if (status.status === "COMPLETED") {
        const result = await fal.queue.result(MODEL, { requestId: request_id }) as {
          data: { video?: { url: string }; videos?: Array<{ url: string }> };
        };
        const videoUrl = result?.data?.video?.url || result?.data?.videos?.[0]?.url;
        if (!videoUrl) {
          return NextResponse.json(
            { error: "Video completed but no URL found", raw: JSON.stringify(result?.data).slice(0, 400) },
            { status: 500 }
          );
        }
        console.log("[seeddance] done:", videoUrl.slice(0, 80));
        return NextResponse.json({ videoUrl });
      }

      if (status.status === "FAILED") {
        return NextResponse.json({ error: `SeedDance job failed: ${status.error || "unknown"}` }, { status: 500 });
      }
    }

    return NextResponse.json({ error: "SeedDance timed out after 9 minutes" }, { status: 504 });
  } catch (err) {
    console.error("[seeddance] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
