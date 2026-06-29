import { NextRequest, NextResponse } from "next/server";
import { safeClientMessage } from "@/lib/client-error";
import { proxify, resolveInput } from "@/lib/media-proxy";

export const maxDuration = 300;

const FAL_KEY = process.env.FAL_KEY!;

async function falPost(path: string, body: unknown, retries = 2): Promise<unknown> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`https://queue.fal.run/${path}`, {
        method: "POST",
        headers: {
          Authorization: `Key ${FAL_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`fal POST ${path} → ${res.status}: ${await res.text()}`);
      return res.json();
    } catch (err) {
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
  throw new Error("unreachable");
}

async function falGet(url: string, retries = 2): Promise<unknown> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { headers: { Authorization: `Key ${FAL_KEY}` } });
      if (!res.ok) throw new Error(`fal GET ${url} → ${res.status}: ${await res.text()}`);
      return res.json();
    } catch (err) {
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  throw new Error("unreachable");
}


async function pollUntilDone(statusUrl: string, resultUrl: string, maxAttempts = 50): Promise<string> {
  let consecutiveErrors = 0;
  for (let i = 0; i < maxAttempts; i++) {
    await new Promise((r) => setTimeout(r, 4000));
    let status: Record<string, unknown>;
    try {
      status = await falGet(statusUrl) as Record<string, unknown>;
      consecutiveErrors = 0;
    } catch (err) {
      if (++consecutiveErrors >= 3) throw err;
      continue;
    }
    if (status.status === "COMPLETED") {
      const result = await falGet(resultUrl) as Record<string, unknown>;
      console.log("[add-overlay] poll result:", JSON.stringify(result).slice(0, 300));
      const url =
        (result?.video as Record<string, string>)?.url ||
        (result?.video_url as string) ||
        (result?.url as string);
      if (!url) throw new Error("Overlay completed but no video URL: " + JSON.stringify(result).slice(0, 200));
      return url;
    }
    if (status.status === "FAILED") throw new Error(`Overlay job failed: ${status.error || "unknown"}`);
  }
  throw new Error("Overlay timed out");
}

export async function POST(req: NextRequest) {
  let videoUrl: string | undefined;
  try {
    const body = await req.json();
    videoUrl = resolveInput(body.videoUrl); // client may send a proxied url → resolve to the REAL provider url for fetch/processing
    const { model, outputLang = "中文", skipSubtitles = false } = body;
    if (!videoUrl) return NextResponse.json({ error: "videoUrl is required" }, { status: 400 });

    // If caller explicitly skips subtitles, return the original video unchanged
    if (skipSubtitles) {
      return NextResponse.json({ videoUrl: proxify(videoUrl) });
    }

    // Map outputLang → language code for VEED subtitles
    const LANG_CODE: Record<string, string> = {
      "中文": "zh", "English": "en-US", "日本語": "ja-JP", "한국어": "ko-KR",
      "العربية": "ar-SA", "Português": "pt-BR",
    };
    const subtitleLang = LANG_CODE[outputLang] ?? "zh";

    // Burn subtitles from native speech via VEED (works for both veo3 and seeddance)
    const submitted = await falPost("veed/subtitles", {
      video_url: videoUrl,
      preset: "hustle",
      language: subtitleLang,
    }) as Record<string, string>;

    console.log("[add-overlay] veed/subtitles submitted (model=%s):", model, JSON.stringify(submitted));
    const overlaidUrl = await pollUntilDone(submitted.status_url, submitted.response_url);
    return NextResponse.json({ videoUrl: proxify(overlaidUrl) });

  } catch (err) {
    // Overlay failed — return original video URL so generation still succeeds
    console.error("add-overlay error:", err);
    return NextResponse.json({ videoUrl: videoUrl ? proxify(videoUrl) : null, overlayError: safeClientMessage(err) });
  }
}
