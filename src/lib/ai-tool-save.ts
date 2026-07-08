import type { SaveGenerationInput } from "@/lib/generations";

const LOCAL_GENERATIONS_KEY = "engintel:local-clip-generations:v1";

function persistLocalGeneration(payload: SaveGenerationInput) {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(LOCAL_GENERATIONS_KEY);
    const current = raw ? JSON.parse(raw) : [];
    const items = Array.isArray(current) ? current : [];
    const now = new Date().toISOString();
    const imageUrls = Array.isArray(payload.images)
      ? payload.images.filter((item): item is string => typeof item === "string" && item.length > 0)
      : [];
    const videoUrl = typeof payload.videoUrl === "string" && payload.videoUrl
      ? payload.videoUrl
      : null;
    const record = {
      id: `local-ai-tool-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      thumbnail_url: payload.thumbnailUrl || imageUrls[0] || videoUrl || "",
      media_type: payload.mediaType,
      prompt_preview: payload.promptPreview || "",
      images: payload.mediaType === "image" ? imageUrls : [],
      video_url: payload.mediaType === "video" ? (videoUrl || null) : null,
      context: payload.context || "",
      created_at: now,
    };
    const merged = [record, ...items].filter((item, index, arr) => {
      const key = item.video_url || item.images?.[0] || item.id;
      return arr.findIndex((candidate) => (candidate.video_url || candidate.images?.[0] || candidate.id) === key) === index;
    });
    window.localStorage.setItem(LOCAL_GENERATIONS_KEY, JSON.stringify(merged.slice(0, 120)));
  } catch {
    // ignore local fallback write failures
  }
}

export async function saveAiToolGeneration(payload: SaveGenerationInput): Promise<void> {
  persistLocalGeneration(payload);
  try {
    await fetch("/api/generations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    // Best effort only — generation should not fail because history save fails.
  }
}
