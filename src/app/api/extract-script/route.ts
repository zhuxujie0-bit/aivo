import { NextRequest, NextResponse } from "next/server";
import { isAllowedImageHost } from "@/lib/fal-media";
import {
  FAL_ASR_MODEL,
  resumeTranscription,
  transcribe,
} from "@/lib/spokesperson";
import {
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
} from "@/lib/credit-guard";
import { EXTRACT_SCRIPT_COST } from "@/lib/credit-costs";
import { safeErrorResponse } from "@/lib/client-error";
import { resolveInput } from "@/lib/media-proxy";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";
import {
  claimAsrJob,
  completeAsrJob,
  getJob,
  markAsrProviderRequest,
  releaseStageClaim,
} from "@/lib/spokesperson-jobs";
import { createHash } from "node:crypto";
import { persistProviderResultWithRetry } from "@/lib/provider-persistence";
import { refundCredits } from "@/lib/credits";
import {
  isFalQueuePendingError,
  isFalQueueTerminalError,
} from "@/lib/fal-queue";
import { buildSpokespersonProviderCallbackUrl } from "@/lib/spokesperson-provider-callback";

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
  jobId?: string;
  requestKey?: string;
}

function asrInputHash(mediaUrl: string, language: string): string {
  return createHash("sha256")
    .update(`${mediaUrl}:${language}`)
    .digest("hex");
}

function asrChargeRef(
  userId: string,
  jobId: string,
  inputHash: string,
  requestKey: string,
): string {
  const digest = createHash("sha256")
    .update(`${userId}:${jobId}:${inputHash}:${requestKey}`)
    .digest("hex")
    .slice(0, 48);
  return `asr:${digest}`;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as ExtractScriptBody;
    const mediaUrl = resolveInput((body.audioUrl || body.videoUrl || "").trim());
    const jobId = (body.jobId || "").trim();
    const requestKey = (body.requestKey || "").trim();
    const languageHint = (body.language || "zh").trim() || "zh";

    if (!mediaUrl) {
      return NextResponse.json(
        { error: "audioUrl or videoUrl is required" },
        { status: 400 },
      );
    }
    if (!isAllowedImageHost(mediaUrl)) {
      return NextResponse.json({ error: `url host not allowed: ${mediaUrl}` }, { status: 400 });
    }
    if (!jobId || !requestKey) {
      return NextResponse.json({ error: "jobId and requestKey are required" }, { status: 400 });
    }

    const session = await resolveActiveUserSession(req);
    if (!session.ok || !session.userId) return inactiveSessionResponse(session);
    const userId = session.userId;
    const job = await getJob(jobId, userId);
    if (!job) {
      return NextResponse.json({ error: "spokesperson job not found" }, { status: 404 });
    }
    const ownedUrls = [job.inputs.clipUrl, job.inputs.sampleAudioUrl, job.outputs.audioUrl]
      .filter((value): value is string => typeof value === "string")
      .map((value) => resolveInput(value));
    if (!ownedUrls.includes(mediaUrl)) {
      return NextResponse.json({ error: "ASR media does not belong to this job" }, { status: 403 });
    }

    const inputHash = asrInputHash(mediaUrl, languageHint);
    if (
      job.outputs.asrInputHash === inputHash
      && typeof job.outputs.asrScript === "string"
      && job.outputs.asrScript
    ) {
      return NextResponse.json({
        script: job.outputs.asrScript,
        language: job.outputs.asrLanguage,
        durationSecs: job.outputs.asrDurationSecs,
        cost: 0,
      });
    }
    if (
      job.outputs.asrInputHash === inputHash
      && typeof job.outputs.asrProviderRequestId === "string"
      && typeof job.outputs.asrProviderModel === "string"
      && typeof job.outputs.asrAttemptId === "string"
    ) {
      const attemptId = job.outputs.asrAttemptId;
      let resumedCompleted = false;
      try {
        const { text, language, durationSecs } = await resumeTranscription(
          job.outputs.asrProviderRequestId,
          job.outputs.asrProviderModel,
        );
        resumedCompleted = true;
        const saved = await persistProviderResultWithRetry(() =>
          completeAsrJob(jobId, userId, attemptId, {
            script: text,
            language,
            durationSecs,
          }, job.outputs.asrProviderCharged === true ? EXTRACT_SCRIPT_COST : 0),
        );
        if (!saved) throw new Error("ASR completed but could not be saved");
        return NextResponse.json({ script: text, language, durationSecs, cost: 0 });
      } catch (error) {
        if (isFalQueuePendingError(error)) {
          return NextResponse.json(
            { status: "processing", requestId: error.requestId },
            { status: 202 },
          );
        }
        if (!isFalQueueTerminalError(error)) throw error;
        if (
          !resumedCompleted
          && job.outputs.asrProviderCharged === true
          && typeof job.outputs.asrChargeRef === "string"
        ) {
          await refundCredits(
            userId,
            EXTRACT_SCRIPT_COST,
            "refund:extract-script",
            `refund:${job.outputs.asrChargeRef}`,
          );
        }
        if (!resumedCompleted) {
          await releaseStageClaim(jobId, userId, "asrAttemptId", attemptId, String(error));
        }
        throw error;
      }
    }
    const chargeRef = asrChargeRef(userId, jobId, inputHash, requestKey);
    const claimed = await claimAsrJob(jobId, userId, requestKey, inputHash, chargeRef);
    if (!claimed) {
      return NextResponse.json({ error: "ASR is already being generated" }, { status: 409 });
    }

    let charge;
    let providerRequestPersisted = false;
    try {
      charge = await chargeForGeneration(userId, EXTRACT_SCRIPT_COST, "extract-script", chargeRef);
    } catch (e) {
      await releaseStageClaim(jobId, userId, "asrAttemptId", requestKey, String(e));
      if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
      throw e;
    }

    try {
      // Default to Chinese: this is a 中文 e-commerce product, and Whisper's
      // auto-detect occasionally mis-reads Mandarin audio and "translates" it to
      // English. Force zh unless the caller explicitly overrides.
      const webhookUrl = buildSpokespersonProviderCallbackUrl(req.url, {
        stage: "asr",
        userId,
        jobId,
        attemptId: requestKey,
        charged: charge.charged,
      });
      const { text, language, durationSecs } = await transcribe(
        mediaUrl,
        languageHint,
        {
          webhookUrl,
          onEnqueue: async (requestId, model) => {
            const persisted = await persistProviderResultWithRetry(() =>
              markAsrProviderRequest(
                jobId,
                userId,
                requestKey,
                requestId,
                model || FAL_ASR_MODEL,
                charge.charged,
              ),
            );
            if (!persisted) {
              throw new Error("ASR submitted but provider request could not be saved");
            }
            providerRequestPersisted = true;
          },
        },
      );
      const saved = await persistProviderResultWithRetry(() =>
        completeAsrJob(jobId, userId, requestKey, {
          script: text,
          language,
          durationSecs,
        }, charge.charged ? EXTRACT_SCRIPT_COST : 0),
      );
      if (!saved) throw new Error("ASR completed but could not be saved");
      return NextResponse.json({ script: text, language, durationSecs, cost: EXTRACT_SCRIPT_COST });
    } catch (err) {
      if (isFalQueuePendingError(err)) {
        return NextResponse.json(
          { status: "processing", requestId: err.requestId },
          { status: 202 },
        );
      }
      // If Fal accepted a task but we could not store its request id, there is
      // no durable way to resume it. Restore the app credit and unlock the
      // stage instead of stranding the user behind an invisible provider job.
      if (!providerRequestPersisted || isFalQueueTerminalError(err)) {
        await charge.refund();
        await releaseStageClaim(jobId, userId, "asrAttemptId", requestKey, String(err));
      }
      throw err;
    }
  } catch (err) {
    console.error("[extract-script] error:", err);
    return safeErrorResponse(err);
  }
}
