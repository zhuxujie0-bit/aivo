import { fal } from "@fal-ai/client";
import { rehostAssetUrls } from "@/lib/object-storage";
import { open, seal } from "@/lib/seal";
import {
  isAllowedConfiguredMediaUrl,
  isAllowedImageHost,
} from "@/lib/url-allowlist";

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

function requireFalKey(): string {
  const key = process.env.FAL_KEY?.trim();
  if (!key) throw new Error("FAL_KEY is not configured");
  fal.config({ credentials: key });
  return key;
}

function isTrustedEmbeddingUrl(url: string): boolean {
  return isAllowedImageHost(url) || isAllowedConfiguredMediaUrl(url);
}

export function isFalQwenVoiceId(id: string): boolean {
  return id.startsWith(FAL_QWEN_VOICE_PREFIX);
}

export function encodeFalQwenVoiceId(embeddingUrl: string): string {
  if (!isTrustedEmbeddingUrl(embeddingUrl)) {
    throw new Error("untrusted qwen voice embedding url");
  }
  return `${FAL_QWEN_VOICE_PREFIX}${seal(embeddingUrl)}`;
}

export function decodeFalQwenVoiceId(voiceId: string): string | null {
  if (!isFalQwenVoiceId(voiceId)) return null;
  const token = voiceId.slice(FAL_QWEN_VOICE_PREFIX.length);
  const embeddingUrl = open(token);
  if (!embeddingUrl || !isTrustedEmbeddingUrl(embeddingUrl)) return null;
  return embeddingUrl;
}

export async function submitFalQwenVoiceClone(audioUrl: string): Promise<string> {
  requireFalKey();
  const submitted = await fal.queue.submit(FAL_QWEN_VOICE_CLONE_MODEL, {
    input: { audio_url: audioUrl },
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

export async function getFalQwenVoiceCloneStatus(
  cloneId: string,
): Promise<VoiceCloneStatusResult> {
  requireFalKey();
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

  const { urls } = await rehostAssetUrls(`voice-embedding-${cloneId}`, [providerUrl]);
  const hostedUrl = urls[0] || providerUrl;
  const voiceId = encodeFalQwenVoiceId(hostedUrl);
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
