// ── Conversational memory shared types + assembly (chat-edit-iterate Phase 2/3) ──
// One source of truth for the `history` payload the chat page sends to
// /api/expand-prompt and how that route turns it into OpenAI `messages`. Keeping
// the shape here (instead of inline in page.tsx) lets the route import the exact
// same types — no drift between producer and consumer.

// One turn of prior conversation, as the page extracts it from its `messages[]`.
// `imageRefs` carries the *generated* assets of an assistant turn: their CDN URLs
// (short — never base64) plus the prompt that produced them, each tagged with the
// global asset label (图1, 图2 …) so the model and the page agree on references.
export type HistoryImageRef = {
  url: string;
  prompt?: string;
  label: string; // e.g. "图3" — stable, chronological, used for EDIT_TARGET resolution
};

export type HistoryTurn =
  | { role: "user"; text: string }
  | { role: "assistant"; text: string; imageRefs?: HistoryImageRef[] };

// ── Tunables ──────────────────────────────────────────────────────────────────
// How many of the most-recent turns are sent verbatim. Older turns get collapsed
// into a single short Chinese summary so a long session still fits the window.
export const RECENT_TURNS_VERBATIM = 8;
// Cap on how many prior generated images are attached as real `image_url` parts
// (vision is the expensive bit). The most-recent N images become visual parts;
// EVERY prior image still appears in the text manifest by label+prompt, so even
// old images stay referenceable cheaply.
export const MAX_VISION_IMAGES = 4;
// Above this many total turns we run a server-side summarization pass on the
// overflow. Below it, everything is recent enough to pass verbatim.
export const SUMMARIZE_OVER_TURNS = RECENT_TURNS_VERBATIM + 2;

// Trim a generating-prompt down to a manifest-friendly snippet.
export function snippet(s: string | undefined, max = 80): string {
  if (!s) return "";
  const oneLine = s.replace(/\s+/g, " ").trim();
  return oneLine.length > max ? oneLine.slice(0, max) + "…" : oneLine;
}

// A flat label→url map of every generated image in the whole session, in
// chronological order. Sent ALONGSIDE the (possibly trimmed) `history` so the
// server can always resolve an EDIT_TARGET 图号 to a concrete URL — even when the
// referenced image lives in a turn that fell outside the trimmed replay window.
export type AssetEntry = { label: string; url: string; prompt?: string };

// Build the human-readable asset manifest ("图1 — <prompt snippet>") from a flat
// asset list, in chronological order. This is what lets the model resolve "第二张
// / 那个手机支架那张" to a concrete 图号, and what the page uses to map an
// EDIT_TARGET 图号 back to a URL.
export function buildAssetManifest(entries: AssetEntry[]): string {
  return entries
    .map((e) => `${e.label}：${snippet(e.prompt) || "（已生成图片）"}`)
    .join("\n");
}

// Flatten every image ref across the (full, untrimmed) turns into the asset list.
export function flattenAssets(turns: HistoryTurn[]): AssetEntry[] {
  const out: AssetEntry[] = [];
  for (const t of turns) {
    if (t.role !== "assistant" || !t.imageRefs) continue;
    for (const ref of t.imageRefs) out.push({ label: ref.label, url: ref.url, prompt: ref.prompt });
  }
  return out;
}
