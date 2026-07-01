import { NextRequest, NextResponse } from "next/server";
import { isAllowedMediaHost } from "@/lib/url-allowlist";
import { safeErrorResponse } from "@/lib/client-error";
import { resolveInput } from "@/lib/media-proxy";
import { resolveUserId } from "@/lib/credit-guard";
import { userHasPaidPlan } from "@/lib/credits";
import { watermarkVideoBuffer } from "@/lib/watermark";

// 视频下载走服务端,这样免费/仅充值档用户能被烧进 AIVO 水印(客户端直接 fetch 无法打)。
// 水印是 BEST-EFFORT:服务器没装 ffmpeg / 转码失败 → 原样返回视频,下载绝不失败。
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    const { videoUrl: rawUrl } = (await req.json()) as { videoUrl?: string };
    if (!rawUrl) return NextResponse.json({ error: "videoUrl is required" }, { status: 400 });
    const videoUrl = resolveInput(rawUrl);
    if (!isAllowedMediaHost(videoUrl)) return NextResponse.json({ error: "videoUrl host not allowed" }, { status: 400 });

    const res = await fetch(videoUrl);
    if (!res.ok) throw new Error(`Failed to fetch video: ${res.status}`);
    let buffer: Buffer = Buffer.from(await res.arrayBuffer());

    const paidPlan = await userHasPaidPlan(resolveUserId(req));
    if (!paidPlan) {
      try { buffer = await watermarkVideoBuffer(buffer); }
      catch (e) { console.error("[download-video] watermark skipped, serving clean:", String(e)); }
    }

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "video/mp4",
        "Content-Disposition": `attachment; filename="szyqai.mp4"`,
        "Content-Length": String(buffer.length),
      },
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
