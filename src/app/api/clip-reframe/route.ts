// POST /api/clip-reframe — 把一条已生成的切片重新裁切成多平台尺寸。
//
// Input:  { videoUrl: string, ratios?: ("9:16"|"3:4"|"1:1"|"16:9")[] }
// Output: { outputs: { ratio, url }[] }
//
// Unlike /api/clip (HeyGen fetches the url), THIS route downloads the url on our
// own server for ffmpeg, so the SSRF guard is load-bearing. Auth: /api/clip-reframe
// is registered in src/proxy.ts PROTECTED_PREFIXES (requires szyqai_auth cookie).
//
// Cost: CLIP_REFRAME_COST is 0 in v1 (local transcode, ~free) — no charge/refund
// wiring needed yet. resolveUserId is still read so pricing is a one-line change
// later.

import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/credit-guard";
import { resolveInput } from "@/lib/media-proxy";
import { isSafePublicHttpsUrl } from "@/lib/url-guard";
import { reframeClip, ALL_RATIOS, isClipRatio, type ClipRatio } from "@/lib/clip-reframe";
import { safeErrorResponse } from "@/lib/client-error";

// Reframing at 1080p with a blur filtergraph is heavier than a plain trim; allow
// headroom for up to 4 ratios on a short clip. On the long-lived Node server this
// is honored; clips are ≤3 min so a pass is seconds.
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { videoUrl: rawVideoUrl, ratios: rawRatios } = body as Record<string, unknown>;

    // Resolve a proxied url back to the REAL provider url before validation.
    const videoUrl = typeof rawVideoUrl === "string" ? resolveInput(rawVideoUrl) : rawVideoUrl;
    if (typeof videoUrl !== "string" || videoUrl.trim().length === 0) {
      return NextResponse.json({ error: "videoUrl is required" }, { status: 400 });
    }
    if (!isSafePublicHttpsUrl(videoUrl.trim())) {
      return NextResponse.json({ error: "videoUrl must be a public https URL" }, { status: 400 });
    }

    // Requested ratios → validated subset; default to all when omitted.
    const ratios: ClipRatio[] = Array.isArray(rawRatios)
      ? (rawRatios.filter(isClipRatio) as ClipRatio[])
      : ALL_RATIOS;
    if (ratios.length === 0) {
      return NextResponse.json({ error: "no valid ratios requested" }, { status: 400 });
    }

    // Read (auth already enforced by proxy); reserved for future per-user pricing.
    resolveUserId(req);

    const outputs = await reframeClip(videoUrl.trim(), ratios);
    if (outputs.length === 0) {
      return NextResponse.json({ error: "reframe produced no outputs" }, { status: 502 });
    }
    return NextResponse.json({ outputs });
  } catch (err) {
    console.error("[clip-reframe] error:", err);
    return safeErrorResponse(err);
  }
}
