import { NextRequest, NextResponse } from "next/server";
import { safeErrorResponse } from "@/lib/client-error";
import { isAllowedImageHost } from "@/lib/fal-media";
import { resolveInput } from "@/lib/media-proxy";
import {
  issueViralVideoQuote,
  probeMotionVideo,
} from "@/lib/viral-video-quote";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    let body: { videoUrl?: unknown };
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "请求格式不正确" }, { status: 400 });
    }

    if (typeof body.videoUrl !== "string" || !body.videoUrl.trim()) {
      return NextResponse.json({ error: "请先上传参考动作视频" }, { status: 400 });
    }

    const videoUrl = resolveInput(body.videoUrl.trim());
    if (!isAllowedImageHost(videoUrl)) {
      return NextResponse.json({ error: "参考视频地址不可用，请重新上传" }, { status: 400 });
    }

    try {
      const durationSeconds = await probeMotionVideo(videoUrl);
      const quote = issueViralVideoQuote(videoUrl, durationSeconds);
      return NextResponse.json({
        durationSeconds: quote.durationSeconds,
        billableSeconds: quote.billableSeconds,
        creditsPerSecond: quote.creditsPerSecond,
        cost: quote.cost,
        quoteToken: quote.quoteToken,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "参考视频无法处理";
      if (/3-30|无法读取参考视频时长/.test(message)) {
        return NextResponse.json({ error: message }, { status: 400 });
      }
      throw error;
    }
  } catch (error) {
    console.error("[viral-video/quote] error:", error);
    return safeErrorResponse(error);
  }
}
