import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { isAllowedImageHost } from "@/lib/fal-media";
import { resolveInput } from "@/lib/media-proxy";
import {
  getVoiceCloneStatus,
  submitVoiceClone,
  extractAudioFromVideo,
  FfmpegUnavailableError,
  VOICE_CLONE_MIN_SECONDS,
} from "@/lib/spokesperson";
import {
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
} from "@/lib/credit-guard";
import { VOICE_CLONE_SURCHARGE } from "@/lib/credit-costs";
import { safeErrorResponse } from "@/lib/client-error";
import { getJob, patchJob } from "@/lib/spokesperson-jobs";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";

// Fal Qwen cloning is asynchronous. The client polls GET until the queued clone
// is ready; maxDuration only provides headroom for provider and storage calls.
export const maxDuration = 120;

// Stage 1 of the spokesperson pipeline: a voice sample → a reusable cloned
// voice id (an encrypted Fal Qwen embedding handle) the wizard later uses for TTS.
//
// The user uploads their recorded CLIP. Qwen voice-clone needs AUDIO, so:
//   - audioUrl supplied (user uploaded mp3/m4a, or a sibling extracted it) → clone directly.
//   - only videoUrl supplied → try server-side audio extraction (gated behind
//     SPOKESPERSON_FFMPEG; OFF on prod). If unavailable → 422 telling the client
//     to upload audio directly or use a preset voice (no charge).
//
// Charge = VOICE_CLONE_SURCHARGE, refunded on any failure.

interface VoiceCloneBody {
  audioUrl?: string;
  videoUrl?: string;
  jobId?: string;
  previewText?: string; // optional — MiniMax returns a preview clip if present
}

function isShortSampleError(msg: string): boolean {
  return /too short|too_short|duration|no speech|no_speech|too quiet/i.test(msg);
}

function voiceCloneChargeRef(userId: string, jobId: string, cloneId: string): string {
  const taskId = jobId || cloneId;
  const digest = createHash("sha256")
    .update(`${userId}:${taskId}:${cloneId}`)
    .digest("hex")
    .slice(0, 48);
  return `voice-clone:${digest}`;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as VoiceCloneBody;
    const audioUrl = resolveInput(body.audioUrl?.trim());
    const videoUrl = resolveInput(body.videoUrl?.trim());

    if (!audioUrl && !videoUrl) {
      return NextResponse.json(
        { error: "audioUrl or videoUrl is required" },
        { status: 400 },
      );
    }
    // SSRF — uploads may come back as same-origin /api/m/... proxy urls; resolve
    // those back to the real provider url BEFORE checking the host allowlist.
    for (const u of [audioUrl, videoUrl].filter(Boolean) as string[]) {
      if (!isAllowedImageHost(u)) {
        return NextResponse.json({ error: `url host not allowed: ${u}` }, { status: 400 });
      }
    }

    const session = await resolveActiveUserSession(req);
    if (!session.ok || !session.userId) return inactiveSessionResponse(session);
    const userId = session.userId;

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
                "当前环境暂时无法处理这段视频里的声音，请换一段素材后再试，或先改用预置音色。",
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

    try {
      const { cloneId } = await submitVoiceClone(cloneAudioUrl);
      if (body.jobId) {
        await patchJob(body.jobId, userId, {
          status: "rewriting",
          stage: "voice-cloning",
          error: null,
          outputs: { voiceCloneId: cloneId, voiceId: "", voicePreviewUrl: "" },
        });
      }
      return NextResponse.json({ cloneId, status: "processing" }, { status: 202 });
    } catch (err) {
      const msg = String(err);
      if (isShortSampleError(msg)) {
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

export async function GET(req: NextRequest) {
  try {
    const cloneId = (req.nextUrl.searchParams.get("cloneId") || "").trim();
    const jobId = (req.nextUrl.searchParams.get("jobId") || "").trim();
    if (!cloneId) {
      return NextResponse.json({ error: "cloneId is required" }, { status: 400 });
    }

    const session = await resolveActiveUserSession(req);
    if (!session.ok || !session.userId) return inactiveSessionResponse(session);
    const userId = session.userId;

    const status = await getVoiceCloneStatus(cloneId);
    if (status.status === "processing") {
      return NextResponse.json({ status: "processing", cloneId });
    }

    const job = jobId ? await getJob(jobId, userId) : null;

    if (status.status === "failed") {
      if (jobId) {
        await patchJob(jobId, userId, {
          status: "failed",
          stage: "voice-clone-failed",
          error: status.error || "voice clone failed",
        });
      }
      const msg = String(status.error || "voice clone failed");
      if (isShortSampleError(msg)) {
        return NextResponse.json(
          {
            error: "audio_too_short",
            message: `克隆音色需要至少 ${VOICE_CLONE_MIN_SECONDS} 秒清晰人声，请上传更长的样本。`,
          },
          { status: 422 },
        );
      }
      return safeErrorResponse(status.error || "voice clone failed");
    }

    if (!status.voiceId) {
      throw new Error("voice clone completed without voice id");
    }

    if (job?.outputs?.voiceId && job?.outputs?.voiceCloneId === cloneId) {
      return NextResponse.json({
        status: "completed",
        voiceId: String(job.outputs.voiceId),
        previewUrl: status.previewUrl || (typeof job.outputs.voicePreviewUrl === "string" ? job.outputs.voicePreviewUrl : undefined),
        cost: 0,
      });
    }

    let charged = false;
    try {
      await chargeForGeneration(
        userId,
        VOICE_CLONE_SURCHARGE,
        "voice-clone",
        voiceCloneChargeRef(userId, jobId, cloneId),
      );
      charged = true;
    } catch (e) {
      if (e instanceof GuardInsufficient) {
        return insufficientCreditsResponse(e.balance, e.needed);
      }
      throw e;
    }

    if (jobId) {
      await patchJob(jobId, userId, {
        status: "rewriting",
        stage: "voice-cloned",
        error: null,
        outputs: {
          voiceCloneId: cloneId,
          voiceId: status.voiceId,
          voicePreviewUrl: status.previewUrl,
        },
        creditsDelta: charged ? VOICE_CLONE_SURCHARGE : 0,
      });
    }

    return NextResponse.json({
      status: "completed",
      voiceId: status.voiceId,
      previewUrl: status.previewUrl,
      cost: charged ? VOICE_CLONE_SURCHARGE : 0,
    });
  } catch (err) {
    console.error("[voice-clone GET] error:", err);
    return safeErrorResponse(err);
  }
}
