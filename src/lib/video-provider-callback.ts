import { isSealConfigured, open, seal } from "@/lib/seal";
import { configuredPublicOrigin } from "@/lib/spokesperson-provider-callback";

export interface VideoProviderCallbackPayload {
  assetId: string;
  userId: string;
  model: string;
  cost: number;
  chargeRef: string;
  chargeReason: string;
  expiresAt: number;
}

const CALLBACK_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function buildVideoProviderCallbackUrl(
  payload: Omit<VideoProviderCallbackPayload, "expiresAt">,
): string | undefined {
  const origin = configuredPublicOrigin();
  if (
    !origin
    || !isSealConfigured()
    || !payload.assetId
    || !payload.userId
    || !payload.model
    || !payload.chargeRef
  ) {
    return undefined;
  }
  const token = seal(JSON.stringify({
    ...payload,
    expiresAt: Date.now() + CALLBACK_MAX_AGE_MS,
  }));
  const url = new URL("/api/provider-callback/video", origin);
  url.searchParams.set("token", token);
  return url.toString();
}

export function openVideoProviderCallback(
  token: string,
): VideoProviderCallbackPayload | null {
  const raw = open(token);
  if (!raw) return null;
  try {
    const payload = JSON.parse(raw) as Partial<VideoProviderCallbackPayload>;
    if (
      !payload
      || typeof payload.assetId !== "string"
      || !payload.assetId
      || typeof payload.userId !== "string"
      || !payload.userId
      || typeof payload.model !== "string"
      || !payload.model
      || typeof payload.cost !== "number"
      || payload.cost < 0
      || typeof payload.chargeRef !== "string"
      || !payload.chargeRef
      || typeof payload.chargeReason !== "string"
      || !payload.chargeReason
      || typeof payload.expiresAt !== "number"
      || payload.expiresAt < Date.now()
      || payload.expiresAt > Date.now() + CALLBACK_MAX_AGE_MS
    ) {
      return null;
    }
    return payload as VideoProviderCallbackPayload;
  } catch {
    return null;
  }
}
