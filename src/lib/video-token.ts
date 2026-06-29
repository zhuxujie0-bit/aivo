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

/** Seal {model, provider} into the opaque token returned as the `model` field. */
export function sealVideoToken(model: string | null, provider?: string | null): string {
  try {
    return seal(JSON.stringify({ m: model ?? null, p: provider ?? null }));
  } catch {
    // No secret configured (shouldn't happen in prod) — degrade to raw so polling
    // still works rather than breaking generation.
    return model ?? "";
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
): { model: string | null; provider: string | null } {
  if (rawModel) {
    const dec = open(rawModel);
    if (dec) {
      try {
        const o = JSON.parse(dec) as { m?: string | null; p?: string | null };
        return { model: o.m ?? null, provider: o.p ?? null };
      } catch {
        /* not our JSON — fall through to literal */
      }
    }
  }
  return { model: rawModel ?? null, provider: rawProvider ?? null };
}
