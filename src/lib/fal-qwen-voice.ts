import { fal } from "@fal-ai/client";
import { rehostAssetUrls } from "@/lib/object-storage";
import { open, seal } from "@/lib/seal";
import {
  isAllowedConfiguredMediaUrl,
  isAllowedImageHost,
} from "@/lib/url-allowlist";
import {
  FalQueueOutputError,
  runFalQueueRequest,
  type FalQueueRunOptions,
} from "@/lib/fal-queue";
import { resolveMediaProviderForUseCase } from "@/lib/media-provider-config";

export const FAL_QWEN_VOICE_PREFIX = "fal-qwen:";
export const FAL_QWEN_VOICE_CLONE_MODEL =
  process.env.FAL_QWEN_VOICE_CLONE_MODEL || "fal-ai/qwen-3-tts/clone-voice/1.7b";
export const FAL_QWEN_VOICE_TTS_MODEL =
  process.env.FAL_QWEN_VOICE_TTS_MODEL || "fal-ai/qwen-3-tts/text-to-speech/1.7b";

export interface VoiceCloneStatusResult {
  status: "processing" | "completed" | "failed";
  voiceId?: string;
  previewUrl?: string;
  error?: string;
}

export interface FalQwenTtsResult {
  audioUrl: string;
  durationMs?: number;
}

export interface FalQwenVoiceAccess {
  userId: string;
  jobId: string;
}

interface FalQwenVoiceHandlePayload {
  embeddingUrl: string;
  userId: string;
  jobId: string;
}

// Fal defaults to 200 codec tokens, which cuts cloned Chinese narration at
// roughly 16 seconds. Keep enough headroom for the 20-30 second product clips.
const QWEN_TTS_MAX_NEW_TOKENS = 360;

async function requireFalKey(): Promise<string> {
  const provider = await resolveMediaProviderForUseCase("digital-human-voice");
  if (!provider || provider.provider !== "fal") {
    throw new Error("FAL_KEY is not configured for digital-human-voice");
  }
  fal.config({ credentials: provider.apiKey });
  return provider.apiKey;
}

function isTrustedEmbeddingUrl(url: string): boolean {
  return isAllowedImageHost(url) || isAllowedConfiguredMediaUrl(url);
}

export function isFalQwenVoiceId(id: string): boolean {
  return id.startsWith(FAL_QWEN_VOICE_PREFIX);
}

export function encodeFalQwenVoiceId(
  embeddingUrl: string,
  userId: string,
  jobId: string,
): string {
  if (!isTrustedEmbeddingUrl(embeddingUrl)) {
    throw new Error("untrusted qwen voice embedding url");
  }
  const payload: FalQwenVoiceHandlePayload = {
    embeddingUrl,
    userId,
    jobId,
  };
  return `${FAL_QWEN_VOICE_PREFIX}${seal(JSON.stringify(payload))}`;
}

export function decodeFalQwenVoiceId(
  voiceId: string,
  expectedUserId?: string,
  expectedJobId?: string,
): string | null {
  if (!isFalQwenVoiceId(voiceId)) return null;
  const token = voiceId.slice(FAL_QWEN_VOICE_PREFIX.length);
  const opened = open(token);
  if (!opened) return null;
  try {
    const payload = JSON.parse(opened) as FalQwenVoiceHandlePayload;
    if (
      !payload
      || typeof payload.embeddingUrl !== "string"
      || typeof payload.userId !== "string"
      || typeof payload.jobId !== "string"
      || (expectedUserId && payload.userId !== expectedUserId)
      || (expectedJobId && payload.jobId !== expectedJobId)
      || !isTrustedEmbeddingUrl(payload.embeddingUrl)
    ) {
      return null;
    }
    return payload.embeddingUrl;
  } catch {
    return null;
  }
}

export async function submitFalQwenVoiceClone(
  audioUrl: string,
  referenceText?: string,
  options?: { webhookUrl?: string },
): Promise<string> {
  await requireFalKey();
  const submitted = await fal.queue.submit(FAL_QWEN_VOICE_CLONE_MODEL, {
    input: {
      audio_url: audioUrl,
      ...(referenceText ? { reference_text: referenceText } : {}),
    },
    webhookUrl: options?.webhookUrl,
  });
  const requestId = submitted.request_id;
  if (!requestId) throw new Error("Fal Qwen voice clone did not return a request id");
  console.info("[fal-qwen-voice] clone submitted", {
    provider: "fal",
    model: FAL_QWEN_VOICE_CLONE_MODEL,
    operation: "clone",
    requestId,
    status: "submitted",
  });
  return requestId;
}

async function ensureTrustedEmbeddingUrl(providerUrl: string, cloneId: string): Promise<string> {
  const { urls } = await rehostAssetUrls(`voice-embedding-${cloneId}`, [providerUrl]);
  const rehostedUrl = urls[0] || providerUrl;
  if (isTrustedEmbeddingUrl(rehostedUrl)) return rehostedUrl;

  const response = await fetch(providerUrl);
  if (!response.ok) {
    throw new Error(`qwen voice embedding download failed: HTTP ${response.status}`);
  }
  const contentType = response.headers.get("content-type") || "application/octet-stream";
  const falUrl = await fal.storage.upload(
    new Blob([new Uint8Array(await response.arrayBuffer())], { type: contentType }),
  );
  if (!isTrustedEmbeddingUrl(falUrl)) {
    throw new Error("qwen voice embedding could not be moved to trusted storage");
  }
  return falUrl;
}

export async function getFalQwenVoiceCloneStatus(
  cloneId: string,
  access: FalQwenVoiceAccess,
): Promise<VoiceCloneStatusResult> {
  await requireFalKey();
  const queueStatus = await fal.queue.status(FAL_QWEN_VOICE_CLONE_MODEL, {
    requestId: cloneId,
    logs: false,
  }) as { status: string; error?: string };

  if (queueStatus.status === "FAILED") {
    console.info("[fal-qwen-voice] clone failed", {
      provider: "fal",
      model: FAL_QWEN_VOICE_CLONE_MODEL,
      operation: "clone",
      requestId: cloneId,
      status: "failed",
    });
    return { status: "failed", error: queueStatus.error || "音色克隆失败" };
  }
  if (queueStatus.status !== "COMPLETED") {
    return { status: "processing" };
  }

  const result = await fal.queue.result(FAL_QWEN_VOICE_CLONE_MODEL, {
    requestId: cloneId,
  }) as { data?: { speaker_embedding?: { url?: string }; audio?: { url?: string } } };
  const providerUrl = result.data?.speaker_embedding?.url;
  if (!providerUrl) {
    return { status: "failed", error: "音色克隆完成但未返回音色文件" };
  }

  const hostedUrl = await ensureTrustedEmbeddingUrl(providerUrl, cloneId);
  const voiceId = encodeFalQwenVoiceId(hostedUrl, access.userId, access.jobId);
  console.info("[fal-qwen-voice] clone completed", {
    provider: "fal",
    model: FAL_QWEN_VOICE_CLONE_MODEL,
    operation: "clone",
    requestId: cloneId,
    status: "completed",
  });
  return {
    status: "completed",
    voiceId,
    previewUrl: result.data?.audio?.url,
  };
}

async function ensureFalHostedAudio(audioUrl: string): Promise<string> {
  if (isAllowedImageHost(audioUrl) || isAllowedConfiguredMediaUrl(audioUrl)) {
    return audioUrl;
  }
  const response = await fetch(audioUrl);
  if (!response.ok) {
    throw new Error(`qwen tts audio download failed: HTTP ${response.status}`);
  }
  const contentType = response.headers.get("content-type") || "audio/mpeg";
  return fal.storage.upload(
    new Blob([new Uint8Array(await response.arrayBuffer())], { type: contentType }),
  );
}

export async function synthesizeFalQwenSpeech(
  text: string,
  voiceId: string,
  referenceText?: string,
  access?: FalQwenVoiceAccess,
  queueOptions?: FalQueueRunOptions,
): Promise<FalQwenTtsResult> {
  const startedAt = Date.now();
  try {
    const credentials = await requireFalKey();
    const embeddingUrl = decodeFalQwenVoiceId(
      voiceId,
      access?.userId,
      access?.jobId,
    );
    if (!embeddingUrl) throw new Error("invalid qwen voice id");

    const result = await runFalQueueRequest<{
      audio?: { url?: string; duration?: number };
    }>(FAL_QWEN_VOICE_TTS_MODEL, {
        text,
        speaker_voice_embedding_file_url: embeddingUrl,
        language: "Auto",
        max_new_tokens: QWEN_TTS_MAX_NEW_TOKENS,
        ...(referenceText ? { reference_text: referenceText } : {}),
      }, { ...queueOptions, credentials });

    const providerAudioUrl = result.data?.audio?.url;
    if (!providerAudioUrl) throw new FalQueueOutputError("qwen tts returned no audio url");
    const audioUrl = await ensureFalHostedAudio(providerAudioUrl);
    const duration = result.data?.audio?.duration;
    console.info("[fal-qwen-voice] tts completed", {
      provider: "fal",
      model: FAL_QWEN_VOICE_TTS_MODEL,
      operation: "tts",
      status: "completed",
      durationMs: Date.now() - startedAt,
    });
    return {
      audioUrl,
      durationMs: typeof duration === "number" ? Math.round(duration * 1000) : undefined,
    };
  } catch (error) {
    console.info("[fal-qwen-voice] tts failed", {
      provider: "fal",
      model: FAL_QWEN_VOICE_TTS_MODEL,
      operation: "tts",
      status: "failed",
      durationMs: Date.now() - startedAt,
      errorCategory: error instanceof Error ? error.name : "UnknownError",
    });
    throw error;
  }
}

export async function resumeFalQwenSpeech(
  requestId: string,
  text: string,
  voiceId: string,
  referenceText?: string,
  access?: FalQwenVoiceAccess,
): Promise<FalQwenTtsResult> {
  return synthesizeFalQwenSpeech(
    text,
    voiceId,
    referenceText,
    access,
    { requestId },
  );
}
