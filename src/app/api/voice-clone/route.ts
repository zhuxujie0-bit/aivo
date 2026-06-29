import { NextRequest, NextResponse } from "next/server";
import { isAllowedImageHost } from "@/lib/fal-media";
import {
  cloneVoice,
  extractAudioFromVideo,
  FfmpegUnavailableError,
  VOICE_CLONE_MIN_SECONDS,
} from "@/lib/spokesperson";
import {
  resolveUserId,
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
} from "@/lib/credit-guard";
import { VOICE_CLONE_SURCHARGE } from "@/lib/credit-costs";
import { safeErrorResponse } from "@/lib/client-error";

// HeyGen instant clone submits fast but we poll until ready (~seconds, up to
// ~80s). The prod server is long-lived Node (pm2, Singapore) with no serverless
// time cap, so a blocking poll is safe; maxDuration is a no-op there.
export const maxDuration = 120;

// Stage 1 of the spokesperson pipeline: a voice sample → a reusable cloned
// voice id (HeyGen voice id) the wizard later uses for TTS.
//
// The user uploads their recorded CLIP. HeyGen voice-clone needs AUDIO, so:
//   - audioUrl supplied (user uploaded mp3/m4a, or a sibling extracted it) → clone directly.
//   - only videoUrl supplied → try server-side audio extraction (gated behind
//     SPOKESPERSON_FFMPEG; OFF on prod). If unavailable → 422 telling the client
//     to upload audio directly or use a preset voice (no charge).
//
// Charge = VOICE_CLONE_SURCHARGE, refunded on any failure.

interface VoiceCloneBody {
  audioUrl?: string;
  videoUrl?: string;
  previewText?: string; // optional — MiniMax returns a preview clip if present
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as VoiceCloneBody;
    const audioUrl = body.audioUrl?.trim();
    const videoUrl = body.videoUrl?.trim();

    if (!audioUrl && !videoUrl) {
      return NextResponse.json(
        { error: "audioUrl or videoUrl is required" },
        { status: 400 },
      );
    }
    // SSRF — both must be fal CDN urls (they come from /api/upload).
    for (const u of [audioUrl, videoUrl].filter(Boolean) as string[]) {
      if (!isAllowedImageHost(u)) {
        return NextResponse.json({ error: `url host not allowed: ${u}` }, { status: 400 });
      }
    }

    // Resolve the audio to clone from. If only a video was given, attempt
    // extraction BEFORE charging — so an ffmpeg-unavailable bail is free.
    let cloneAudioUrl = audioUrl;
    if (!cloneAudioUrl && videoUrl) {
      try {
        cloneAudioUrl = await extractAudioFromVideo(videoUrl);
      } catch (e) {
        if (e instanceof FfmpegUnavailableError) {
          return NextResponse.json(
            {
              error: "audio_extraction_unavailable",
              message:
                "暂不支持从视频中提取音频用于声音克隆。请直接上传一段音频(mp3/m4a)，或选择一个预置音色。",
            },
            { status: 422 },
          );
        }
        throw e;
      }
    }
    if (!cloneAudioUrl) {
      return NextResponse.json({ error: "no audio to clone" }, { status: 400 });
    }

    // Charge (refund on failure). Voice clone is the +15 surcharge tier.
    const userId = resolveUserId(req);
    let charge;
    try {
      charge = await chargeForGeneration(userId, VOICE_CLONE_SURCHARGE, "voice-clone");
    } catch (e) {
      if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
      throw e;
    }

    try {
      const { voiceId, previewUrl } = await cloneVoice(cloneAudioUrl, body.previewText);
      return NextResponse.json({ voiceId, previewUrl, cost: VOICE_CLONE_SURCHARGE });
    } catch (err) {
      await charge.refund();
      const msg = String(err);
      // Surface a "sample too short / too quiet" validation as a clean 422.
      if (/too short|too_short|duration|no speech|no_speech|too quiet/i.test(msg)) {
        return NextResponse.json(
          {
            error: "audio_too_short",
            message: `克隆音色需要至少 ${VOICE_CLONE_MIN_SECONDS} 秒清晰人声，请上传更长的样本。`,
          },
          { status: 422 },
        );
      }
      throw err;
    }
  } catch (err) {
    console.error("[voice-clone] error:", err);
    return safeErrorResponse(err);
  }
}
