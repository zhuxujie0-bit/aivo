import { fal } from "@fal-ai/client";
import { open, seal } from "@/lib/seal";
import {
  isAllowedConfiguredMediaUrl,
  isAllowedImageHost,
} from "@/lib/url-allowlist";

fal.config({ credentials: process.env.FAL_KEY });

export const FAL_QWEN_VOICE_PREFIX = "fal-qwen:";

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
