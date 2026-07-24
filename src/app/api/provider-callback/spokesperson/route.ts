import { NextRequest, NextResponse } from "next/server";
import { refundCredits } from "@/lib/credits";
import { EXTRACT_SCRIPT_COST, TTS_COST, VOICE_CLONE_SURCHARGE } from "@/lib/credit-costs";
import { FAL_QWEN_VOICE_TTS_MODEL, isFalQwenVoiceId } from "@/lib/fal-qwen-voice";
import { isFalQueuePendingError, isFalQueueTerminalError } from "@/lib/fal-queue";
import { verifyFalWebhookSignature } from "@/lib/fal-webhook";
import {
  FAL_ASR_MODEL,
  FAL_TTS_MODEL,
  getVoiceCloneStatus,
  resumeSynthesizeSpeech,
  resumeTranscription,
} from "@/lib/spokesperson";
import {
  completeAsrJob,
  completeTtsJob,
  completeVoiceCloneJob,
  failVoiceCloneJob,
  getJob,
  markAsrProviderRequest,
  markTtsProviderRequest,
  markVoiceCloneProviderRequest,
  releaseStageClaim,
  type SpokespersonJob,
} from "@/lib/spokesperson-jobs";
import {
  openSpokespersonProviderCallback,
  type SpokespersonProviderCallbackPayload,
} from "@/lib/spokesperson-provider-callback";
import { persistProviderResultWithRetry } from "@/lib/provider-persistence";

export const maxDuration = 60;

function callbackRequestId(body: unknown): string | undefined {
  if (!body || typeof body !== "object") return undefined;
  const record = body as Record<string, unknown>;
  const nested = [record, record.data, record.payload]
    .filter((value): value is Record<string, unknown> => !!value && typeof value === "object");
  for (const candidate of nested) {
    const requestId = candidate.request_id ?? candidate.requestId;
    if (typeof requestId === "string" && requestId.trim()) return requestId.trim();
  }
  return undefined;
}

function accepted(): NextResponse {
  return NextResponse.json({ ok: true });
}

function retry(message: string): NextResponse {
  return NextResponse.json({ ok: false, status: "processing", message }, { status: 202 });
}

async function refundStage(
  userId: string,
  charged: boolean,
  amount: number,
  reason: string,
  chargeRef: unknown,
): Promise<boolean> {
  if (!charged || typeof chargeRef !== "string" || !chargeRef) return true;
  const balance = await refundCredits(userId, amount, reason, `refund:${chargeRef}`);
  return balance !== null;
}

async function settleAsr(
  payload: SpokespersonProviderCallbackPayload,
  job: SpokespersonJob,
  receivedRequestId?: string,
): Promise<NextResponse> {
  if (job.outputs.asrAttemptId !== payload.attemptId) return accepted();
  let requestId = typeof job.outputs.asrProviderRequestId === "string"
    ? job.outputs.asrProviderRequestId
    : receivedRequestId;
  let model = typeof job.outputs.asrProviderModel === "string"
    ? job.outputs.asrProviderModel
    : FAL_ASR_MODEL;

  if (!requestId) return retry("Fal callback did not include a request id");
  if (!job.outputs.asrProviderRequestId) {
    const marked = await persistProviderResultWithRetry(() =>
      markAsrProviderRequest(
        payload.jobId,
        payload.userId,
        payload.attemptId,
        requestId!,
        model,
        payload.charged,
      ),
    );
    if (!marked) return retry("ASR task persistence is temporarily unavailable");
    requestId = marked.outputs.asrProviderRequestId as string;
    model = marked.outputs.asrProviderModel as string;
  }

  try {
    const result = await resumeTranscription(requestId, model, {
      timeoutMs: 5_000,
      pollIntervalMs: 250,
    });
    const saved = await persistProviderResultWithRetry(() =>
      completeAsrJob(payload.jobId, payload.userId, payload.attemptId, {
        script: result.text,
        language: result.language,
        durationSecs: result.durationSecs,
      }, payload.charged ? EXTRACT_SCRIPT_COST : 0),
    );
    return saved ? accepted() : retry("ASR result persistence is temporarily unavailable");
  } catch (error) {
    if (isFalQueuePendingError(error)) return retry("ASR is still processing");
    if (!isFalQueueTerminalError(error)) throw error;
    if (!await refundStage(
      payload.userId,
      payload.charged,
      EXTRACT_SCRIPT_COST,
      "refund:extract-script",
      job.outputs.asrChargeRef,
    )) return retry("ASR refund persistence is temporarily unavailable");
    const released = await releaseStageClaim(
      payload.jobId,
      payload.userId,
      "asrAttemptId",
      payload.attemptId,
      String(error),
    );
    return released ? accepted() : retry("ASR failure persistence is temporarily unavailable");
  }
}

async function settleTts(
  payload: SpokespersonProviderCallbackPayload,
  job: SpokespersonJob,
  receivedRequestId?: string,
): Promise<NextResponse> {
  if (job.outputs.ttsAttemptId !== payload.attemptId) return accepted();
  const text = typeof job.outputs.ttsProviderText === "string" ? job.outputs.ttsProviderText : "";
  const voiceId = typeof job.outputs.ttsProviderVoiceId === "string" ? job.outputs.ttsProviderVoiceId : "";
  const ttsLang = typeof job.outputs.ttsProviderLang === "string" ? job.outputs.ttsProviderLang : "中文";
  const speed = Number(job.outputs.ttsProviderSpeed) || 1;
  if (!text || !voiceId) return retry("TTS task inputs are not available yet");

  let requestId = typeof job.outputs.ttsProviderRequestId === "string"
    ? job.outputs.ttsProviderRequestId
    : receivedRequestId;
  let model = typeof job.outputs.ttsProviderModel === "string"
    ? job.outputs.ttsProviderModel
    : isFalQwenVoiceId(voiceId)
      ? FAL_QWEN_VOICE_TTS_MODEL
      : FAL_TTS_MODEL;

  if (!requestId) return retry("Fal callback did not include a request id");
  if (!job.outputs.ttsProviderRequestId) {
    const marked = await persistProviderResultWithRetry(() =>
      markTtsProviderRequest(
        payload.jobId,
        payload.userId,
        payload.attemptId,
        requestId!,
        model,
        payload.charged,
        text,
      ),
    );
    if (!marked) return retry("TTS task persistence is temporarily unavailable");
    requestId = marked.outputs.ttsProviderRequestId as string;
    model = marked.outputs.ttsProviderModel as string;
  }

  try {
    const result = await resumeSynthesizeSpeech(
      requestId,
      model,
      text,
      voiceId,
      speed,
      undefined,
      isFalQwenVoiceId(voiceId) ? { userId: payload.userId, jobId: payload.jobId } : undefined,
      { timeoutMs: 5_000, pollIntervalMs: 250 },
    );
    const saved = await persistProviderResultWithRetry(() =>
      completeTtsJob(payload.jobId, payload.userId, payload.attemptId, {
        audioUrl: result.audioUrl,
        voiceId,
        ttsLang,
        durationMs: result.durationMs,
        translatedText: text,
      }, payload.charged ? TTS_COST : 0),
    );
    return saved ? accepted() : retry("TTS result persistence is temporarily unavailable");
  } catch (error) {
    if (isFalQueuePendingError(error)) return retry("TTS is still processing");
    if (!isFalQueueTerminalError(error)) throw error;
    if (!await refundStage(
      payload.userId,
      payload.charged,
      TTS_COST,
      "refund:tts",
      job.outputs.ttsChargeRef,
    )) return retry("TTS refund persistence is temporarily unavailable");
    const released = await releaseStageClaim(
      payload.jobId,
      payload.userId,
      "ttsAttemptId",
      payload.attemptId,
      String(error),
    );
    return released ? accepted() : retry("TTS failure persistence is temporarily unavailable");
  }
}

async function settleVoiceClone(
  payload: SpokespersonProviderCallbackPayload,
  job: SpokespersonJob,
  receivedRequestId?: string,
): Promise<NextResponse> {
  if (job.outputs.voiceCloneAttemptId !== payload.attemptId) return accepted();
  let cloneId = typeof job.outputs.voiceCloneId === "string"
    ? job.outputs.voiceCloneId
    : receivedRequestId;
  if (!cloneId) return retry("Fal callback did not include a clone id");

  if (!job.outputs.voiceCloneId) {
    const chargeRef = typeof job.outputs.voiceCloneChargeRef === "string"
      ? job.outputs.voiceCloneChargeRef
      : "";
    const marked = await persistProviderResultWithRetry(() =>
      markVoiceCloneProviderRequest(
        payload.jobId,
        payload.userId,
        payload.attemptId,
        cloneId!,
        payload.charged,
        chargeRef,
        VOICE_CLONE_SURCHARGE,
      ),
    );
    if (!marked) return retry("voice clone task persistence is temporarily unavailable");
    cloneId = marked.outputs.voiceCloneId as string;
  }

  const status = await getVoiceCloneStatus(cloneId, {
    userId: payload.userId,
    jobId: payload.jobId,
  });
  if (status.status === "processing") return retry("voice clone is still processing");
  if (status.status === "failed") {
    if (!await refundStage(
      payload.userId,
      payload.charged,
      VOICE_CLONE_SURCHARGE,
      "refund:voice-clone",
      job.outputs.voiceCloneChargeRef,
    )) return retry("voice clone refund persistence is temporarily unavailable");
    const failed = await failVoiceCloneJob(
      payload.jobId,
      payload.userId,
      cloneId,
      status.error || "voice clone failed",
    );
    return failed ? accepted() : retry("voice clone failure persistence is temporarily unavailable");
  }
  if (!status.voiceId) return retry("voice clone completed without a voice id");
  const saved = await persistProviderResultWithRetry(() =>
    completeVoiceCloneJob(payload.jobId, payload.userId, payload.attemptId, cloneId!, {
      voiceId: status.voiceId!,
      previewUrl: status.previewUrl,
    }),
  );
  return saved ? accepted() : retry("voice clone result persistence is temporarily unavailable");
}

export async function POST(req: NextRequest) {
  const rawBody = Buffer.from(await req.arrayBuffer());
  const verified = await verifyFalWebhookSignature(req.headers, rawBody);
  if (!verified.valid) {
    return NextResponse.json({ error: "invalid Fal webhook signature" }, { status: 401 });
  }
  const token = req.nextUrl.searchParams.get("token") || "";
  const payload = openSpokespersonProviderCallback(token);
  if (!payload) return NextResponse.json({ error: "invalid callback token" }, { status: 401 });

  try {
    const body = JSON.parse(rawBody.toString("utf8")) as unknown;
    const job = await getJob(payload.jobId, payload.userId);
    if (!job) return NextResponse.json({ error: "spokesperson job not found" }, { status: 404 });
    const requestId = callbackRequestId(body);
    if (!requestId || requestId !== verified.requestId) {
      return NextResponse.json({ error: "webhook request id mismatch" }, { status: 400 });
    }
    if (payload.stage === "asr") return await settleAsr(payload, job, requestId);
    if (payload.stage === "tts") return await settleTts(payload, job, requestId);
    return await settleVoiceClone(payload, job, requestId);
  } catch (error) {
    console.error("[spokesperson provider callback] error:", error);
    return NextResponse.json({ error: "callback processing failed" }, { status: 503 });
  }
}
