// ──────────────────────────────────────────────────────────────────────────
// Video poll token — hides the model id + provider from the browser.
//
// A video submit used to return { model: "fal-ai/veo3.1", provider: "ark" },
// which the client round-tripped to /api/video-status?model=…&provider=… —
// both plainly visible in F12. Now the submit returns an OPAQUE sealed token in
// the `model` field (and no `provider` field); the client round-trips it
// blindly. The server normally polls using the model/provider stored in the
// DB row (keyed by requestId), so the token is only ever opened on the rare
// fallback path (no persisted row / DB down).
// ──────────────────────────────────────────────────────────────────────────
import { seal, open } from "@/lib/seal";

export const UNSEALED_VIDEO_TOKEN_PREFIX = "aivo-video:";

export interface VideoTokenOptions {
  // Used only when the database persistence layer is unavailable locally. The
  // value has already been validated by the submit route before it is sealed.
  spokespersonBackground?: unknown;
  requestId?: string;
  userId?: string;
  assetId?: string;
}

interface VideoTokenPayload {
  m: string | null;
  p: string | null;
  b?: unknown;
  r?: string;
  u?: string;
  a?: string;
}

function makePayload(
  model: string | null,
  provider?: string | null,
  options?: VideoTokenOptions,
): VideoTokenPayload {
  return {
    m: model ?? null,
    p: provider ?? null,
    b: options?.spokespersonBackground,
    r: options?.requestId,
    u: options?.userId,
    a: options?.assetId,
  };
}

function parsePayload(raw: string): VideoTokenPayload | null {
  try {
    const o = JSON.parse(raw) as {
      m?: string | null;
      p?: string | null;
      b?: unknown;
      r?: string;
      u?: string;
      a?: string;
    };
    return {
      m: o.m ?? null,
      p: o.p ?? null,
      b: o.b,
      r: typeof o.r === "string" ? o.r : undefined,
      u: typeof o.u === "string" ? o.u : undefined,
      a: typeof o.a === "string" ? o.a : undefined,
    };
  } catch {
    return null;
  }
}

function sealFallback(payload: string): string {
  return `${UNSEALED_VIDEO_TOKEN_PREFIX}${Buffer.from(payload, "utf8").toString("base64url")}`;
}

function openFallback(rawModel: string): VideoTokenPayload | null {
  if (!rawModel.startsWith(UNSEALED_VIDEO_TOKEN_PREFIX)) return null;
  try {
    const encoded = rawModel.slice(UNSEALED_VIDEO_TOKEN_PREFIX.length);
    return parsePayload(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

/** Seal poll metadata into the opaque token returned as the `model` field. */
export function sealVideoToken(
  model: string | null,
  provider?: string | null,
  options?: VideoTokenOptions,
): string {
  const payload = JSON.stringify(makePayload(model, provider, options));
  try {
    return seal(payload);
  } catch {
    // Local/dev can run without MEDIA_PROXY_SECRET. Preserve the fallback poll
    // contract so background post-processing does not silently become "original".
    return sealFallback(payload);
  }
}

/**
 * Recover {model, provider} from what the client sent back. Tries to open it as
 * a sealed token; falls back to treating the raw value as a literal model id
 * (legacy clients / pre-change jobs), with the separate provider param.
 */
export function openVideoToken(
  rawModel: string | null,
  rawProvider?: string | null,
): {
  model: string | null;
  provider: string | null;
  spokespersonBackground?: unknown;
  requestId?: string;
  userId?: string;
  assetId?: string;
  trusted: boolean;
} {
  if (rawModel) {
    const fallback = openFallback(rawModel);
    if (fallback) {
      return {
        model: fallback.m,
        provider: fallback.p,
        spokespersonBackground: fallback.b,
        requestId: fallback.r,
        userId: fallback.u,
        assetId: fallback.a,
        trusted: false,
      };
    }

    const dec = open(rawModel);
    if (dec) {
      const payload = parsePayload(dec);
      if (payload) {
        return {
          model: payload.m,
          provider: payload.p,
          spokespersonBackground: payload.b,
          requestId: payload.r,
          userId: payload.u,
          assetId: payload.a,
          trusted: true,
        };
      }
    }
  }
  return {
    model: rawModel ?? null,
    provider: rawProvider ?? null,
    trusted: false,
  };
}
