import { NextRequest, NextResponse } from "next/server";
import { safeErrorResponse } from "@/lib/client-error";
import { resolveUserId } from "@/lib/credit-guard";
import { userHasPaidPlan } from "@/lib/credits";
import { DownloadSourceError, readDownloadSource } from "@/lib/download-source";
import { normalizeVideoContentType } from "@/lib/media-content-type";
import { watermarkVideoBuffer } from "@/lib/watermark";

// 视频下载走服务端,这样免费/仅充值档用户能被烧进 AIVO 水印(客户端直接 fetch 无法打)。
// 水印是 BEST-EFFORT:服务器没装 ffmpeg / 转码失败 → 原样返回视频,下载绝不失败。
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    const { videoUrl: rawUrl } = (await req.json()) as { videoUrl?: string };
    if (!rawUrl) return NextResponse.json({ error: "videoUrl is required" }, { status: 400 });
    const { buffer: sourceBuffer, contentType } = await readDownloadSource(rawUrl, "video");
    let buffer = sourceBuffer;
    let finalContentType = normalizeVideoContentType(contentType);

    const paidPlan = await userHasPaidPlan(resolveUserId(req));
    if (!paidPlan) {
      try {
        buffer = await watermarkVideoBuffer(buffer);
        finalContentType = "video/mp4";
      }
      catch (e) { console.error("[download-video] watermark skipped, serving clean:", String(e)); }
    }

    const extension = finalContentType === "video/webm" ? "webm" : finalContentType === "video/quicktime" ? "mov" : "mp4";

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": finalContentType,
        "Content-Disposition": `attachment; filename="szyqai.${extension}"`,
        "Content-Length": String(buffer.length),
      },
    });
  } catch (err) {
    if (err instanceof DownloadSourceError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return safeErrorResponse(err);
  }
}
