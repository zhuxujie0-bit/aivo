import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";

export const maxDuration = 30;

fal.config({ credentials: process.env.FAL_KEY });

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const requestId = searchParams.get("requestId");
    const model = searchParams.get("model");

    if (!requestId?.trim()) {
      return NextResponse.json({ error: "Missing requestId" }, { status: 400 });
    }
    if (!model?.trim()) {
      return NextResponse.json({ error: "Missing model" }, { status: 400 });
    }

    const status = await fal.queue.status(model, {
      requestId,
      logs: true,
    }) as { status: string; error?: string };

    console.log("[video-status]", model, requestId.slice(0, 12), "→", status.status);

    if (status.status === "COMPLETED") {
      const result = await fal.queue.result(model, { requestId }) as {
        data: { video?: { url: string }; videos?: Array<{ url: string }> };
      };
      const videoUrl =
        result?.data?.video?.url ||
        result?.data?.videos?.[0]?.url;

      if (!videoUrl) {
        return NextResponse.json(
          { status: "COMPLETED", error: "Video completed but no URL found" },
          { status: 200 }
        );
      }

      console.log("[video-status] done:", videoUrl.slice(0, 80));
      return NextResponse.json({ status: "COMPLETED", videoUrl });
    }

    if (status.status === "FAILED") {
      return NextResponse.json({
        status: "FAILED",
        error: status.error || "Video generation failed",
      });
    }

    // IN_PROGRESS, IN_QUEUE, or any other status
    return NextResponse.json({ status: status.status });
  } catch (err) {
    console.error("[video-status] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
