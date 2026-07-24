import { NextRequest, NextResponse } from "next/server";
import {
  synthesizeSpeech,
  needsTranslation,
  isAllowedTargetLang,
  isValidSpokespersonVoiceId,
  resumeSynthesizeSpeech,
  translateScript,
} from "@/lib/spokesperson";
import {
  chargeForGeneration,
  GuardInsufficient,
  insufficientCreditsResponse,
} from "@/lib/credit-guard";
import { TTS_COST } from "@/lib/credit-costs";
import { safeErrorResponse } from "@/lib/client-error";
import { proxify } from "@/lib/media-proxy";
import { inactiveSessionResponse, resolveActiveUserSession } from "@/lib/user-session";
import { isFalQwenVoiceId } from "@/lib/fal-qwen-voice";
import {
  claimTtsJob,
  completeTtsJob,
  getJob,
  markTtsProviderRequest,
  prepareTtsProviderInput,
  releaseStageClaim,
  type SpokespersonJob,
} from "@/lib/spokesperson-jobs";
import { createHash } from "node:crypto";
import { persistProviderResultWithRetry } from "@/lib/provider-persistence";
import { refundCredits } from "@/lib/credits";
import {
  isFalQueuePendingError,
  isFalQueueTerminalError,
} from "@/lib/fal-queue";
import { buildSpokespersonProviderCallbackUrl } from "@/lib/spokesperson-provider-callback";

// TTS is fast; direct JSON return well under the 60s cap.
export const maxDuration = 60;

// Stage 4: read `text` in `voiceId`. synthesizeSpeech() routes preset voices to
// MiniMax, new cloned voices to Fal Qwen, and historical saved ids to HeyGen.
// Every result is returned on an allowed media host for the lipsync stage.

interface TtsBody {
  text?: string;
  voiceId?: string;
  speed?: number; // 0.5–2.0, default 1
  // Optional target language for the voiceover. Absent / "" / 中文 / 中文(原文) /
  // 原文 → no translation (synthesize the original text). Otherwise the script is
  // translated into targetLang before TTS. Validated against an allowlist.
  targetLang?: string;
  referenceText?: string;
  jobId?: string;
  requestKey?: string;
}

function digestInput(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function ttsChargeRef(
  userId: string,
  jobId: string,
  inputHash: string,
  requestKey: string,
): string {
  const digest = createHash("sha256")
    .update(`${userId}:${jobId}:${inputHash}:${requestKey}`)
    .digest("hex")
    .slice(0, 48);
  return `tts:${digest}`;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as TtsBody;
    const text = (body.text || "").trim();
    const voiceId = (body.voiceId || "").trim();
    const targetLang = (body.targetLang || "").trim();
    const referenceText = (body.referenceText || "").trim().slice(0, 2000) || undefined;
    const jobId = (body.jobId || "").trim();
    const requestKey = (body.requestKey || "").trim();

    if (!text) {
      return NextResponse.json({ error: "text is required" }, { status: 400 });
    }
    if (text.length > 5000) {
      return NextResponse.json({ error: "text too long (max 5000 chars)" }, { status: 400 });
    }
    if (!voiceId || !isValidSpokespersonVoiceId(voiceId)) {
      return NextResponse.json({ error: "valid voiceId is required" }, { status: 400 });
    }
    // Reject an unknown targetLang BEFORE charging — keeps arbitrary strings out
    // of the translator prompt.
    if (!isAllowedTargetLang(targetLang)) {
      return NextResponse.json({ error: "unsupported targetLang" }, { status: 400 });
    }
    if (!jobId || !requestKey) {
      return NextResponse.json({ error: "jobId and requestKey is required" }, { status: 400 });
    }

    const session = await resolveActiveUserSession(req);
    if (!session.ok || !session.userId) return inactiveSessionResponse(session);

    const userId = session.userId;
    let job: SpokespersonJob | null = null;
    job = await getJob(jobId, userId);
    if (!job) {
      return NextResponse.json({ error: "spokesperson job not found" }, { status: 404 });
    }
    if (isFalQwenVoiceId(voiceId)) {
      if (!jobId) {
        return NextResponse.json({ error: "jobId is required for cloned voice TTS" }, { status: 400 });
      }
      if (!job || job.outputs.voiceId !== voiceId) {
        return NextResponse.json({ error: "cloned voice does not belong to this job" }, { status: 403 });
      }
    }

    const ttsInputHash = digestInput({
      text,
      voiceId,
      speed: body.speed ?? 1,
      targetLang: targetLang || "中文",
      referenceText: referenceText || "",
    });
    if (
      job.outputs.ttsInputHash === ttsInputHash
      && typeof job.outputs.audioUrl === "string"
      && job.outputs.audioUrl
    ) {
      return NextResponse.json({
        audioUrl: proxify(job.outputs.audioUrl),
        durationMs: job.outputs.ttsDurationMs,
        translatedText: job.outputs.ttsTranslatedText || text,
        cost: 0,
      });
    }
    if (
      job.outputs.ttsInputHash === ttsInputHash
      && typeof job.outputs.ttsProviderRequestId === "string"
      && typeof job.outputs.ttsProviderModel === "string"
      && typeof job.outputs.ttsAttemptId === "string"
    ) {
      const attemptId = job.outputs.ttsAttemptId;
      const spokenText = typeof job.outputs.ttsProviderText === "string"
        ? job.outputs.ttsProviderText
        : needsTranslation(targetLang)
          ? await translateScript(text, targetLang)
          : text;
      let resumedCompleted = false;
      try {
        const { audioUrl, durationMs } = await resumeSynthesizeSpeech(
          job.outputs.ttsProviderRequestId,
          job.outputs.ttsProviderModel,
          spokenText,
          voiceId,
          body.speed,
          referenceText,
          isFalQwenVoiceId(voiceId) ? { userId, jobId } : undefined,
        );
        resumedCompleted = true;
        const saved = await persistProviderResultWithRetry(() =>
          completeTtsJob(jobId, userId, attemptId, {
            audioUrl,
            voiceId,
            ttsLang: targetLang || "中文",
            durationMs,
            translatedText: spokenText,
          }, job.outputs.ttsProviderCharged === true ? TTS_COST : 0),
        );
        if (!saved) throw new Error("TTS completed but could not be saved");
        return NextResponse.json({
          audioUrl: proxify(audioUrl),
          durationMs,
          translatedText: spokenText,
          cost: 0,
        });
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
          && job.outputs.ttsProviderCharged === true
          && typeof job.outputs.ttsChargeRef === "string"
        ) {
          await refundCredits(
            userId,
            TTS_COST,
            "refund:tts",
            `refund:${job.outputs.ttsChargeRef}`,
          );
        }
        if (!resumedCompleted) {
          await releaseStageClaim(jobId, userId, "ttsAttemptId", attemptId, String(error));
        }
        throw error;
      }
    }

    const chargeRef = ttsChargeRef(userId, jobId, ttsInputHash, requestKey);
    const claimed = await claimTtsJob(jobId, userId, requestKey, ttsInputHash, chargeRef);
    if (!claimed) {
      return NextResponse.json({ error: "TTS is already being generated" }, { status: 409 });
    }

    let charge;
    let providerRequestPersisted = false;
    try {
      charge = await chargeForGeneration(
        userId,
        TTS_COST,
        "tts",
        chargeRef,
      );
    } catch (e) {
      await releaseStageClaim(jobId, userId, "ttsAttemptId", requestKey, String(e));
      if (e instanceof GuardInsufficient) return insufficientCreditsResponse(e.balance, e.needed);
      throw e;
    }

    try {
      // Translate the script first when a non-Chinese target language is chosen,
      // so the voice speaks that language. A failure here refunds (catch below).
      const spokenText = needsTranslation(targetLang)
        ? await translateScript(text, targetLang)
        : text;

      // Re-check length AFTER translation: CJK→Latin can expand well past the
      // input cap, and the TTS providers reject overly long input. Fail clean
      // (refund via catch) instead of letting the provider error or truncate.
      if (spokenText.length > 5000) {
        throw new Error("translated text too long for TTS (max 5000 chars)");
      }

      const prepared = await persistProviderResultWithRetry(() =>
        prepareTtsProviderInput(jobId, userId, requestKey, {
          spokenText,
          voiceId,
          ttsLang: targetLang || "中文",
          speed: Math.min(2, Math.max(0.5, Number(body.speed) || 1)),
        }),
      );
      if (!prepared) {
        throw new Error("TTS inputs could not be saved before provider submission");
      }
      const webhookUrl = buildSpokespersonProviderCallbackUrl(req.url, {
        stage: "tts",
        userId,
        jobId,
        attemptId: requestKey,
        charged: charge.charged,
      });
      const { audioUrl, durationMs } = await synthesizeSpeech(
        spokenText,
        voiceId,
        body.speed,
        referenceText,
        isFalQwenVoiceId(voiceId) ? { userId, jobId } : undefined,
        {
          webhookUrl,
          onEnqueue: async (requestId, model) => {
            const persisted = await persistProviderResultWithRetry(() =>
              markTtsProviderRequest(
                jobId,
                userId,
                requestKey,
                requestId,
                model,
                charge.charged,
                spokenText,
              ),
            );
            if (!persisted) {
              throw new Error("TTS submitted but provider request could not be saved");
            }
            providerRequestPersisted = true;
          },
        },
      );
      const saved = await persistProviderResultWithRetry(() =>
        completeTtsJob(jobId, userId, requestKey, {
          audioUrl,
          voiceId,
          ttsLang: targetLang || "中文",
          durationMs,
          translatedText: spokenText,
        }, charge.charged ? TTS_COST : 0),
      );
      if (!saved) {
        throw new Error("TTS completed but could not be saved");
      }
      return NextResponse.json({
        audioUrl: proxify(audioUrl),
        durationMs,
        translatedText: spokenText,
        cost: TTS_COST,
      });
    } catch (err) {
      if (isFalQueuePendingError(err)) {
        return NextResponse.json(
          { status: "processing", requestId: err.requestId },
          { status: 202 },
        );
      }
      // A submitted task without a saved request id cannot be resumed safely.
      // Refund and unlock the stage so the user is never charged for an
      // unreachable provider result.
      if (!providerRequestPersisted || isFalQueueTerminalError(err)) {
        await charge.refund();
        await releaseStageClaim(jobId, userId, "ttsAttemptId", requestKey, String(err));
      }
      throw err;
    }
  } catch (err) {
    console.error("[tts] error:", err);
    return safeErrorResponse(err);
  }
}
