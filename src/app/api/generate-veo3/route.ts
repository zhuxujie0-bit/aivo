import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";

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
    const endpoint = imageUrl ? VEO3_IMAGE_TO_VIDEO : VEO3_TEXT_TO_VIDEO;
    const input: Record<string, unknown> = {
      prompt: prompt.slice(0, 4000),
      aspect_ratio: aspectRatio,
      duration: toVeoDuration(duration),
      resolution: resolution === "1080p" ? "1080p" : "720p",
      generate_audio: true,
    };
    if (imageUrl) input.image_url = imageUrl;

    console.log("[veo3] submitting to:", endpoint, JSON.stringify({ ...input, prompt: input.prompt?.toString().slice(0, 80) }));

    const result = await fal.subscribe(endpoint, {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      input: input as any,
      pollInterval: 5000,
      logs: true,
      onQueueUpdate: (update) => {
        console.log("[veo3] status:", update.status);
      },
    }) as { data: { video?: { url: string }; videos?: Array<{ url: string }> } };

    const videoUrl =
      result?.data?.video?.url ||
      result?.data?.videos?.[0]?.url;

    if (!videoUrl) {
      return NextResponse.json(
        { error: "Video completed but no URL found", raw: JSON.stringify(result?.data).slice(0, 400) },
        { status: 500 }
      );
    }

    return NextResponse.json({ videoUrl });
  } catch (err) {
    console.error("[veo3] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
