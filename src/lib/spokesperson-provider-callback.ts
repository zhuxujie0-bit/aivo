import { open, seal, isSealConfigured } from "@/lib/seal";

export type SpokespersonProviderStage = "asr" | "voice-clone" | "tts";

export interface SpokespersonProviderCallbackPayload {
  stage: SpokespersonProviderStage;
  userId: string;
  jobId: string;
  attemptId: string;
  charged: boolean;
  expiresAt: number;
}

const CALLBACK_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function configuredPublicOrigin(): string | null {
  const configured = [
    process.env.PUBLIC_BASE_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.NEXT_PUBLIC_BASE_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.replace(/^https?:\/\//, "")}`
      : undefined,
    process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL.replace(/^https?:\/\//, "")}`
      : undefined,
  ].find((value) => value?.trim())?.trim();

  try {
    if (!configured) return null;
    const origin = new URL(configured).origin;
    const hostname = new URL(origin).hostname.toLowerCase();
    if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1") {
      return null;
    }
    return origin;
  } catch {
    return null;
  }
}

export function buildSpokespersonProviderCallbackUrl(
  _requestUrl: string,
  payload: Omit<SpokespersonProviderCallbackPayload, "expiresAt">,
): string | undefined {
  if (
    !isSealConfigured()
    || !payload.userId
    || !payload.jobId
    || !payload.attemptId
  ) {
    return undefined;
  }
  const origin = configuredPublicOrigin();
  if (!origin) return undefined;
  const token = seal(JSON.stringify({
    ...payload,
    expiresAt: Date.now() + CALLBACK_MAX_AGE_MS,
  }));
  const url = new URL("/api/provider-callback/spokesperson", origin);
  url.searchParams.set("token", token);
  return url.toString();
}

export function openSpokespersonProviderCallback(
  token: string,
): SpokespersonProviderCallbackPayload | null {
  const raw = open(token);
  if (!raw) return null;
  try {
    const payload = JSON.parse(raw) as Partial<SpokespersonProviderCallbackPayload>;
    if (
      !payload
      || !["asr", "voice-clone", "tts"].includes(String(payload.stage))
      || typeof payload.userId !== "string"
      || !payload.userId
      || typeof payload.jobId !== "string"
      || !payload.jobId
      || typeof payload.attemptId !== "string"
      || !payload.attemptId
      || typeof payload.charged !== "boolean"
      || typeof payload.expiresAt !== "number"
      || payload.expiresAt < Date.now()
      || payload.expiresAt > Date.now() + CALLBACK_MAX_AGE_MS
    ) {
      return null;
    }
    return payload as SpokespersonProviderCallbackPayload;
  } catch {
    return null;
  }
}
