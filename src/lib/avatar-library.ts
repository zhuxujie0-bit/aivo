// 数字人形象库 (preset talking-head avatar images) — MVP static metadata.
//
// The PRIMARY render path in the spokesperson wizard is "lip-sync the new TTS
// audio onto the user's OWN uploaded clip" (video + audio → lipsync). A preset
// avatar is only needed for the ALTERNATE path: a single still image + audio →
// talking-avatar (Hedra character-3), for users who have no clip to upload.
//
// IMPORTANT: stage-5 render (/api/generate-video → selectVideoModel) only
// accepts fal-CDN image urls (SSRF allowlist = fal hosts). So a preset avatar's
// `imageUrl` MUST be a fal.media url, NOT a /public path. Until licensed
// portraits are uploaded to fal.storage, this list is intentionally empty and
// the wizard hides the preset grid — the user-clip lipsync path works today.
//
// To add presets later: upload each licensed 9:16 portrait via /api/upload
// (returns a fal url) and add an entry here. No code change elsewhere.

export interface PresetAvatar {
  id: string;
  name: string;
  imageUrl: string; // MUST be a fal.media CDN url (SSRF allowlist)
  gender: "male" | "female";
  ratio: string; // "9:16"
  recommendedVoiceId?: string; // default voice paired with this look
}

export const PRESET_AVATARS: PresetAvatar[] = [
  // (empty for MVP — see file header. Add fal-hosted licensed portraits here.)
];

export function getPresetAvatar(id: string): PresetAvatar | undefined {
  return PRESET_AVATARS.find((a) => a.id === id);
}
