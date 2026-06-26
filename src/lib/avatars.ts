// ── Preset avatars + avatar-URL validation ──────────────────────────────────
//
// Shared by the 个人中心 UI (the preset grid) and the PUT /api/user/me handler
// (server-side validation). Keep this the single source of truth so the allowed
// set never drifts between client and server.

/** The 8 curated preset avatars, served from `public/avatars/`. */
export const PRESET_AVATARS: string[] = [
  "https://engintel-assets.oss-cn-beijing.aliyuncs.com/avatars/preset-01.png",
  "https://engintel-assets.oss-cn-beijing.aliyuncs.com/avatars/preset-02.png",
  "https://engintel-assets.oss-cn-beijing.aliyuncs.com/avatars/preset-03.png",
  "https://engintel-assets.oss-cn-beijing.aliyuncs.com/avatars/preset-04.png",
  "https://engintel-assets.oss-cn-beijing.aliyuncs.com/avatars/preset-05.png",
  "https://engintel-assets.oss-cn-beijing.aliyuncs.com/avatars/preset-06.png",
  "https://engintel-assets.oss-cn-beijing.aliyuncs.com/avatars/preset-07.png",
  "https://engintel-assets.oss-cn-beijing.aliyuncs.com/avatars/preset-08.png",
];

/**
 * Whether `url` is an acceptable avatar value to persist. Two shapes are
 * allowed — and ONLY these two (arbitrary external URLs are rejected so the
 * avatar can never be used to point at attacker-controlled hosts):
 *
 *   1. A preset path: exactly one of PRESET_AVATARS (`https://engintel-assets.oss-cn-beijing.aliyuncs.com/avatars/preset-NN.png`).
 *   2. A fal CDN URL returned by `/api/upload` (the upload route re-encodes the
 *      image to JPEG and uploads it to fal.storage, which serves from
 *      *.fal.media / fal.ai / *.fal.run hosts over HTTPS).
 *
 * An empty string is also allowed — it clears the avatar back to the default.
 */
export function isValidAvatarUrl(url: string): boolean {
  if (url === "") return true; // clear → fall back to default gradient
  if ((PRESET_AVATARS as string[]).includes(url)) return true;
  return isFalCdnUrl(url);
}

/** fal.storage CDN hosts (where /api/upload puts re-encoded images). */
function isFalCdnUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase();
  return (
    host === "fal.media" ||
    host.endsWith(".fal.media") ||
    host === "fal.ai" ||
    host.endsWith(".fal.ai") ||
    host.endsWith(".fal.run")
  );
}
