import { createClient } from "@supabase/supabase-js";

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

export type Generation = {
  id: string;
  thumbnail_url: string;
  media_type: "image" | "video";
  prompt_preview: string;
  images: string[];
  video_url: string | null;
  context: string;
  created_at: string;
};

export async function saveGeneration(p: {
  thumbnailUrl: string;
  mediaType: "image" | "video";
  promptPreview: string;
  images?: string[];
  videoUrl?: string;
  context: string;
}) {
  const sb = getSupabase();
  if (!sb) return;
  await sb.from("generations").insert({
    thumbnail_url: p.thumbnailUrl,
    media_type: p.mediaType,
    prompt_preview: p.promptPreview,
    images: p.images ?? [],
    video_url: p.videoUrl ?? null,
    context: p.context,
  });
}

export async function loadGenerations(): Promise<Generation[]> {
  const sb = getSupabase();
  if (!sb) return [];
  const { data } = await sb
    .from("generations")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);
  return (data as Generation[]) ?? [];
}
