export type HeyGenKind = "image" | "lipsync";

// 算力 cost per HeyGen generation. HeyGen bills ~$0.05/sec (≈$3/min) from a
// separate prepaid USD wallet, so both HeyGen paths are priced above the fal
// avatar paths and kept in this client-safe constants module.
export const HEYGEN_TALKING_AVATAR_COST = 120;
export const HEYGEN_LIPSYNC_COST = 120;

// Model strings round-tripped through generated_assets and /api/video-status.
// No "/" so they never collide with fal ids; the poll route matches "heygen".
export const HEYGEN_MODEL = {
  image: "heygen-image",
  lipsync: "heygen-lipsync",
} as const;

// Persisted per-clip in /api/heygen/clip-status.
export const HEYGEN_CLIP_MODEL = "heygen-clip";

// Map a round-tripped model string back to its HeyGen kind.
export function heygenKindFromModel(model: string | null | undefined): HeyGenKind | null {
  if (!model) return null;
  if (model === HEYGEN_MODEL.lipsync) return "lipsync";
  if (model === HEYGEN_MODEL.image) return "image";
  if (model.startsWith("heygen")) return "image";
  return null;
}
