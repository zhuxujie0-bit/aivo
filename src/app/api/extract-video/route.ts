import { NextRequest, NextResponse } from "next/server";
import { isAllowedImageHost } from "@/lib/fal-media";

export const maxDuration = 30;

// Stage 2 (front half): a 抖音/小红书 share link → downloadable media.
//
// ┌─ INTERFACE (stable — wire the real parser behind this without UI churn) ──┐
// │ POST { url } → { videoUrl, audioUrl?, title?, desc? }                     │
// └──────────────────────────────────────────────────────────────────────────┘
//
// ⚠️ STUBBED. The real 抖音/小红书 extraction (defeating msToken / X-Bogus
// anti-scrape, fetching a no-watermark direct link, re-uploading to fal.storage)
// is being researched separately — see the wanyi-watermark / 第三方解析 API
// research track in `.team/research/`. Until that lands this route:
//
//   1. If `url` is ALREADY a fal CDN url (a video the user uploaded via
//      /api/upload), it passes it straight through as `videoUrl` — so the
//      "manual fallback" (paste a direct fal video url) works end-to-end TODAY.
//   2. Otherwise it returns 501 not_implemented with a clear message, and the
//      wizard falls back to "直接粘贴文案 / 上传视频" (which always works).
//
// TODO(extraction): replace the 501 branch with the real parser:
//   douyin/xhs url → resolve → no-watermark direct link → fal.storage.upload →
//   return { videoUrl, audioUrl?, title?, desc? }. Keep this response shape.

interface ExtractVideoBody {
  url?: string;
}

export interface ExtractVideoResult {
  videoUrl: string;
  audioUrl?: string;
  title?: string;
  desc?: string;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as ExtractVideoBody;
    const url = body.url?.trim();

    if (!url) {
      return NextResponse.json({ error: "url is required" }, { status: 400 });
    }

    // Manual fallback: a fal CDN video url passes straight through.
    if (isAllowedImageHost(url)) {
      const result: ExtractVideoResult = { videoUrl: url };
      return NextResponse.json(result);
    }

    // Real 抖音/小红书 parsing not wired yet.
    return NextResponse.json(
      {
        error: "not_implemented",
        message:
          "链接自动提取即将上线。请先「直接粘贴文案」或「上传视频/音频」，同样可以一键生成口播视频。",
      },
      { status: 501 },
    );
  } catch (err) {
    console.error("[extract-video] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
