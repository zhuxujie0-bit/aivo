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
  type ChargeHandle,
} from "@/lib/credit-guard";
import { VOICE_CLONE_SURCHARGE } from "@/lib/credit-costs";
import { safeErrorResponse } from "@/lib/client-error";
import {
  claimVoiceCloneJob,
  completeVoiceCloneJob,
  failVoiceCloneJob,
  getJob,
  markVoiceCloneProviderRequest,
  releaseVoiceCloneClaim,
  type SpokespersonJob,
} from "@/lib/spokesperson-jobs";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";
import { refundCredits } from "@/lib/credits";
import { persistProviderResultWithRetry } from "@/lib/provider-persistence";
import { buildSpokespersonProviderCallbackUrl } from "@/lib/spokesperson-provider-callback";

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
  referenceText?: string;
  consent?: boolean;
  requestKey?: string;
}

function isShortSampleError(msg: string): boolean {
  return /too short|too_short|duration|no speech|no_speech|too quiet/i.test(msg);
}

function voiceCloneChargeRef(
  userId: string,
  jobId: string,
  inputHash: string,
  requestKey: string,
): string {
  const digest = createHash("sha256")
    .update(`${userId}:${jobId}:${inputHash}:${requestKey}`)
    .digest("hex")
    .slice(0, 48);
  return `voice-clone:${digest}`;
}

function jobOwnsVoiceSample(
  job: SpokespersonJob,
  audioUrl: string | undefined,
  videoUrl: string | undefined,
): boolean {
  const ownedAudio = resolveInput(
    typeof job.inputs.sampleAudioUrl === "string" ? job.inputs.sampleAudioUrl : undefined,
  );
  const ownedVideo = resolveInput(
    typeof job.inputs.clipUrl === "string" ? job.inputs.clipUrl : undefined,
  );
  return Boolean(
    (audioUrl && ownedAudio && audioUrl === ownedAudio)
    || (videoUrl && ownedVideo && videoUrl === ownedVideo),
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as VoiceCloneBody;
    const audioUrl = resolveInput(body.audioUrl?.trim());
    const videoUrl = resolveInput(body.videoUrl?.trim());
    const referenceText = (body.referenceText || "").trim().slice(0, 2000) || undefined;
    const requestKey = (body.requestKey || "").trim();

    if (!audioUrl && !videoUrl) {
      return NextResponse.json(
        { error: "audioUrl or videoUrl is required" },
        { status: 400 },
      );
    }
    if (!body.consent) {
      return NextResponse.json({ error: "voice clone consent is required" }, { status: 400 });
    }
    if (!body.jobId?.trim() || !requestKey) {
      return NextResponse.json({ error: "jobId and requestKey are required" }, { status: 400 });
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
    const job = await getJob(body.jobId, userId);
    if (!job) {
      return NextResponse.json({ error: "spokesperson job not found" }, { status: 404 });
    }
    if (!jobOwnsVoiceSample(job, audioUrl, videoUrl)) {
      return NextResponse.json({ error: "voice sample does not belong to this job" }, { status: 403 });
    }
    if (job.outputs.voiceId && job.stage === "voice-cloned") {
      return NextResponse.json({
        status: "completed",
        voiceId: String(job.outputs.voiceId),
        previewUrl: typeof job.outputs.voicePreviewUrl === "string"
          ? job.outputs.voicePreviewUrl
          : undefined,
        cost: 0,
      });
    }
    if (job.outputs.voiceCloneId && job.stage !== "voice-clone-failed") {
      return NextResponse.json({
        cloneId: String(job.outputs.voiceCloneId),
        status: "processing",
      }, { status: 202 });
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

    const voiceCloneInputHash = createHash("sha256")
      .update(JSON.stringify({ cloneAudioUrl, referenceText: referenceText || "" }))
      .digest("hex");
    const chargeRef = voiceCloneChargeRef(
      userId,
      body.jobId,
      voiceCloneInputHash,
      requestKey,
    );
    const claimed = await claimVoiceCloneJob(
      body.jobId,
      userId,
      requestKey,
      voiceCloneInputHash,
      chargeRef,
    );
    if (!claimed) {
      return NextResponse.json(
        { error: "voice clone is already being submitted" },
        { status: 409 },
      );
    }

    let charge: ChargeHandle | undefined;
    let providerRequestPersisted = false;
    try {
      try {
        charge = await chargeForGeneration(
          userId,
          VOICE_CLONE_SURCHARGE,
          "voice-clone",
          chargeRef,
        );
      } catch (error) {
        await releaseVoiceCloneClaim(body.jobId, userId, requestKey, String(error));
        if (error instanceof GuardInsufficient) {
          return insufficientCreditsResponse(error.balance, error.needed);
        }
        throw error;
      }

      const webhookUrl = buildSpokespersonProviderCallbackUrl(req.url, {
        stage: "voice-clone",
        userId,
        jobId: body.jobId,
        attemptId: requestKey,
        charged: charge.charged,
      });
      const { cloneId } = await submitVoiceClone(
        cloneAudioUrl,
        referenceText,
        { webhookUrl },
      );
      const saved = await persistProviderResultWithRetry(() =>
        markVoiceCloneProviderRequest(
          body.jobId!,
          userId,
          requestKey,
          cloneId,
          charge?.charged === true,
          chargeRef,
          VOICE_CLONE_SURCHARGE,
        ),
      );
      if (!saved) {
        throw new Error("voice clone submitted but could not be saved");
      }
      providerRequestPersisted = true;
      return NextResponse.json({ cloneId, status: "processing" }, { status: 202 });
    } catch (err) {
      // Fal has no cancellation endpoint for a submitted clone. If its task id
      // could not be persisted, restore the app credit and unlock the stage so
      // the user can retry instead of being stuck on an untraceable request.
      if (!providerRequestPersisted) {
        await charge?.refund();
        await releaseVoiceCloneClaim(body.jobId, userId, requestKey, String(err));
      }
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
    if (!cloneId || !jobId) {
      return NextResponse.json({ error: "cloneId and jobId are required" }, { status: 400 });
    }

    const session = await resolveActiveUserSession(req);
    if (!session.ok || !session.userId) return inactiveSessionResponse(session);
    const userId = session.userId;
    const job = await getJob(jobId, userId);
    if (!job) {
      return NextResponse.json({ error: "spokesperson job not found" }, { status: 404 });
    }
    if (job.outputs.voiceCloneId !== cloneId) {
      return NextResponse.json({ error: "voice clone task does not belong to this job" }, { status: 403 });
    }

    const status = await getVoiceCloneStatus(cloneId, { userId, jobId });
    if (status.status === "processing") {
      return NextResponse.json({ status: "processing", cloneId });
    }

    if (status.status === "failed") {
      const chargeRef = typeof job.outputs.voiceCloneChargeRef === "string"
        ? job.outputs.voiceCloneChargeRef
        : "";
      if (chargeRef && job.outputs.voiceCloneRefunded !== true) {
        const refundedBalance = await refundCredits(
          userId,
          VOICE_CLONE_SURCHARGE,
          "refund:voice-clone",
          `refund:${chargeRef}`,
        );
        if (refundedBalance === null) {
          return NextResponse.json(
            { error: "voice clone failed; refund is pending retry" },
            { status: 503 },
          );
        }
      }
      await failVoiceCloneJob(
        jobId,
        userId,
        cloneId,
        status.error || "voice clone failed",
      );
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

    const attemptId = typeof job.outputs.voiceCloneAttemptId === "string"
      ? job.outputs.voiceCloneAttemptId
      : "";
    const completed = await persistProviderResultWithRetry(() =>
      completeVoiceCloneJob(
        jobId,
        userId,
        attemptId,
        cloneId,
        {
          voiceId: status.voiceId!,
          previewUrl: status.previewUrl,
        },
      ),
    );
    if (!completed) {
      return NextResponse.json(
        { error: "voice clone completed but persistence is pending" },
        { status: 503 },
      );
    }

    return NextResponse.json({
      status: "completed",
      voiceId: status.voiceId,
      previewUrl: status.previewUrl,
      cost: 0,
    });
  } catch (err) {
    console.error("[voice-clone GET] error:", err);
    return safeErrorResponse(err);
  }
}
