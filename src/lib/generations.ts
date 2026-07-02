// Shared (client-safe) types for the generation history (gallery).
//
// Kept in its OWN module — with NO server-only imports (no `pg`) — so client
// components can import the `Generation` type without pulling the node-postgres
// data layer (src/lib/supabase-generations.ts) into the browser bundle.
// The server data layer re-exports this type for convenience.

export type Generation = {
  id: string;
  thumbnail_url: string;
  media_type: "image" | "video";
  prompt_preview: string;
  images: string[];
  video_url: string | null;
  video_urls: string[];
  meta: Record<string, unknown> | null;
  context: string;
  created_at: string;
};

// Payload accepted by POST /api/generations (and saveGeneration()).
export type SaveGenerationInput = {
  thumbnailUrl: string;
  mediaType: "image" | "video";
  promptPreview: string;
  images?: string[];
  videoUrl?: string;
  videoUrls?: string[];
  meta?: Record<string, unknown> | null;
  context: string;
};
