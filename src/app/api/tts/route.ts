import { NextRequest, NextResponse } from "next/server";
import { synthesizeSpeech } from "@/lib/spokesperson";
import { isPresetVoice } from "@/lib/tts-voices";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
} from "@/lib/credit-guard";
import { TTS_COST } from "@/lib/credit-costs";

// TTS is fast; direct JSON return well under the 60s cap.
export const maxDuration = 60;

// Stage 4: read `text` in `voiceId` (a MiniMax preset id OR a HeyGen cloned
// voice id) → a fal CDN audio url. synthesizeSpeech() provider-routes by voice
// type (preset → MiniMax, cloned → HeyGen re-hosted to fal); the fal url feeds
// stage 5 (selectVideoModel needs fal-hosted audio). Charge = TTS_COST.

interface TtsBody {
  text?: string;
  voiceId?: string;
  speed?: number; // 0.5–2.0, default 1
}

// A preset id, or a cloned voice id (HeyGen ids are alphanumeric with -/_; older
// MiniMax "VoiceXXXX" ids also match). Reject obviously bad input early.
function isValidVoiceId(id: string): boolean {
  return isPresetVoice(id) || /^[A-Za-z0-9 ()_一-龥-]{2,80}$/.test(id);
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as TtsBody;
    const text = (body.text || "").trim();
    const voiceId = (body.voiceId || "").trim();

    if (!text) {
      return NextResponse.json({ error: "text is required" }, { status: 400 });
    }
    if (text.length > 5000) {
      return NextResponse.json({ error: "text too long (max 5000 chars)" }, { status: 400 });
    }
    if (!voiceId || !isValidVoiceId(voiceId)) {
      return NextResponse.json({ error: "valid voiceId is required" }, { status: 400 });
    }

    const userId = resolveUserId(req);
    let charge;
    try {
      charge = await chargeForGeneration(userId, TTS_COST, "tts");
    } catch (e) {
      if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
      throw e;
    }

    try {
      const { audioUrl, durationMs } = await synthesizeSpeech(text, voiceId, body.speed);
      return NextResponse.json({ audioUrl, durationMs, cost: TTS_COST });
    } catch (err) {
      await charge.refund();
      throw err;
    }
  } catch (err) {
    console.error("[tts] error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
