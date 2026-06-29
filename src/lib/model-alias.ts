// ──────────────────────────────────────────────────────────────────────────
// model-alias — neutralize the engine "nickname" the client sends in request
// payloads (visible in F12 → request body). The app uses internal labels like
// "gpt-image-2", "veo3", "seeddance", "video" to pick the prompt framework /
// generation path. Those names reveal providers (OpenAI / Google Veo /
// ByteDance), so the client sends an OPAQUE code instead and the server maps it
// back. These are enum labels, not secrets, so a small stable map is enough —
// the point is simply that the provider name never appears in the payload.
//
// Backward compatible: unknown values pass through unchanged, so the server LLM
// (which emits the real labels into tool calls) and any legacy client keep
// working.
// ──────────────────────────────────────────────────────────────────────────
const TO_ALIAS: Record<string, string> = {
  "gpt-image-2": "e1",
  video: "e2",
  veo3: "e3",
  seeddance: "e4",
};
const FROM_ALIAS: Record<string, string> = Object.fromEntries(
  Object.entries(TO_ALIAS).map(([k, v]) => [v, k]),
);

/** Real engine label → opaque code for sending to the server. */
export function aliasModel(name: string | null | undefined): string {
  if (!name) return "";
  return TO_ALIAS[name] ?? name;
}

/** Opaque code → real engine label for use on the server. Passes through unknowns. */
export function unaliasModel(code: string | null | undefined): string {
  if (!code) return "";
  return FROM_ALIAS[code] ?? code;
}
