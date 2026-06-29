import { NextRequest, NextResponse } from "next/server";
import { isAllowedImageHost } from "@/lib/fal-media";
import { transcribe } from "@/lib/spokesperson";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
} from "@/lib/credit-guard";
import { EXTRACT_SCRIPT_COST } from "@/lib/credit-costs";
import { safeErrorResponse } from "@/lib/client-error";

// Wizper ASR usually finishes < 30s; 60s cap is plenty. Direct JSON return.
export const maxDuration = 60;

// Stage 2 (ASR half): an audio OR video url → spoken transcript.
//
// wizper accepts mp4 directly, so a VIDEO url works with NO audio extraction.
// `audioUrl` / `videoUrl` are fal CDN urls from /api/upload. (The 抖音/小红书
// link → media step is /api/extract-video, currently stubbed — see that route.)
//
// Charge = EXTRACT_SCRIPT_COST, refunded on failure.

interface ExtractScriptBody {
  audioUrl?: string;
  videoUrl?: string;
  language?: string; // optional hint, e.g. "zh"; default auto-detect
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as ExtractScriptBody;
    const mediaUrl = (body.audioUrl || body.videoUrl || "").trim();

    if (!mediaUrl) {
      return NextResponse.json(
        { error: "audioUrl or videoUrl is required" },
        { status: 400 },
      );
    }
    if (!isAllowedImageHost(mediaUrl)) {
      return NextResponse.json({ error: `url host not allowed: ${mediaUrl}` }, { status: 400 });
    }

    const userId = resolveUserId(req);
    let charge;
    try {
      charge = await chargeForGeneration(userId, EXTRACT_SCRIPT_COST, "extract-script");
    } catch (e) {
      if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
      throw e;
    }

    try {
      // Default to Chinese: this is a 中文 e-commerce product, and Whisper's
      // auto-detect occasionally mis-reads Mandarin audio and "translates" it to
      // English. Force zh unless the caller explicitly overrides.
      const { text, language, durationSecs } = await transcribe(mediaUrl, body.language || "zh");
      return NextResponse.json({ script: text, language, durationSecs, cost: EXTRACT_SCRIPT_COST });
    } catch (err) {
      await charge.refund();
      throw err;
    }
  } catch (err) {
    console.error("[extract-script] error:", err);
    return safeErrorResponse(err);
  }
}
