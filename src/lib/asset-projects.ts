import type { ProjectData } from "@/lib/projects";
import type { Generation } from "@/lib/generations";

export type ProjectMediaKind = "image" | "video";

export interface ProjectAsset {
  kind: ProjectMediaKind;
  url: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? value as Record<string, unknown> : null;
}

export function collectProjectAssets(project: ProjectData): ProjectAsset[] {
  const assets: ProjectAsset[] = [];
  const seen = new Set<string>();
  const add = (kind: ProjectMediaKind, value: unknown) => {
    if (typeof value !== "string") return;
    const url = value.trim();
    if (!url || seen.has(url)) return;
    seen.add(url);
    assets.push({ kind, url });
  };

  for (const value of project.messages ?? []) {
    const message = asRecord(value);
    if (!message) continue;

    if (message.type === "result" && Array.isArray(message.images)) {
      for (const image of message.images) add("image", image);
    } else if (message.type === "video") {
      add("video", message.videoUrl);
    } else if (message.type === "detail-sections" && Array.isArray(message.sections)) {
      for (const value of message.sections) add("image", asRecord(value)?.url);
    }
  }

  for (const value of project.canvas?.items ?? []) {
    const item = asRecord(value);
    if (!item || (item.kind !== "image" && item.kind !== "video")) continue;
    add(item.kind, item.url);
  }

  return assets;
}

export function projectHasMedia(project: ProjectData, kind: ProjectMediaKind): boolean {
  return collectProjectAssets(project).some((asset) => asset.kind === kind);
}

export function projectCoverForKind(project: ProjectData, kind: ProjectMediaKind): string {
  return collectProjectAssets(project).find((asset) => asset.kind === kind)?.url ?? "";
}

export function collectGenerationAssets(generation: Generation): ProjectAsset[] {
  const values = generation.media_type === "video"
    ? [generation.video_url, ...generation.images, generation.thumbnail_url]
    : [...generation.images, generation.thumbnail_url];
  const seen = new Set<string>();
  return values.flatMap((value) => {
    const url = typeof value === "string" ? value.trim() : "";
    if (!url || seen.has(url)) return [];
    seen.add(url);
    return [{ kind: generation.media_type, url } satisfies ProjectAsset];
  });
}

export function legacyGenerationToProjectData(generation: Generation): ProjectData {
  const assets = collectGenerationAssets(generation);
  const prompt = generation.prompt_preview.trim() || "历史创作";
  const context = generation.context || "历史创作";
  const messages: unknown[] = [{ type: "user", text: prompt, context, ratio: "1:1" }];

  if (generation.media_type === "video") {
    const video = assets[0]?.url ?? "";
    if (video) messages.push({ type: "video", videoUrl: video, context });
  } else {
    const images = assets.map((asset) => asset.url);
    if (images.length > 0) messages.push({ type: "result", images, context, prompt });
  }

  return {
    messages,
    selectedImage: generation.media_type === "image" ? assets[0]?.url ?? null : null,
    selectedVideo: generation.media_type === "video" ? assets[0]?.url ?? null : null,
    canvas: null,
  };
}

export function chunkProjectAssets(assets: ProjectAsset[], size = 40): ProjectAsset[][] {
  const chunkSize = Math.max(1, Math.floor(size));
  const chunks: ProjectAsset[][] = [];
  for (let index = 0; index < assets.length; index += chunkSize) {
    chunks.push(assets.slice(index, index + chunkSize));
  }
  return chunks;
}
