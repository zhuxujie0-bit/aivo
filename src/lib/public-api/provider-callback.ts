import { configuredPublicOrigin } from "@/lib/spokesperson-provider-callback";
import { isSealConfigured, open, seal } from "@/lib/seal";

export interface PublicMediaProviderCallbackPayload {
  clientId: string;
  jobId: string;
  claimId: string;
  expiresAt: number;
}

const CALLBACK_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function buildPublicMediaProviderCallbackUrl(
  payload: Omit<PublicMediaProviderCallbackPayload, "expiresAt">,
): string | undefined {
  const origin = configuredPublicOrigin();
  if (
    !origin
    || !isSealConfigured()
    || !payload.clientId
    || !payload.jobId
    || !payload.claimId
  ) {
    return undefined;
  }
  const token = seal(JSON.stringify({
    ...payload,
    expiresAt: Date.now() + CALLBACK_MAX_AGE_MS,
  }));
  const url = new URL("/api/provider-callback/public-media", origin);
  url.searchParams.set("token", token);
  return url.toString();
}

export function openPublicMediaProviderCallback(
  token: string,
): PublicMediaProviderCallbackPayload | null {
  const raw = open(token);
  if (!raw) return null;
  try {
    const payload = JSON.parse(raw) as Partial<PublicMediaProviderCallbackPayload>;
    if (
      !payload
      || typeof payload.clientId !== "string"
      || !payload.clientId
      || typeof payload.jobId !== "string"
      || !payload.jobId
      || typeof payload.claimId !== "string"
      || !payload.claimId
      || typeof payload.expiresAt !== "number"
      || payload.expiresAt < Date.now()
      || payload.expiresAt > Date.now() + CALLBACK_MAX_AGE_MS
    ) {
      return null;
    }
    return payload as PublicMediaProviderCallbackPayload;
  } catch {
    return null;
  }
}
