import { createClient } from "@supabase/supabase-js";

const CONV_ID = "admin";

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url === "your_supabase_url_here") return null;
  return createClient(url, key);
}

export async function loadConversation() {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data } = await supabase
    .from("conversations")
    .select("messages, selected_image, selected_video")
    .eq("id", CONV_ID)
    .single();
  return data ?? null;
}

export async function saveConversation(payload: {
  messages: unknown[];
  selected_image: string | null;
  selected_video: string | null;
}) {
  const supabase = getSupabase();
  if (!supabase) return;
  await supabase.from("conversations").upsert({
    id: CONV_ID,
    messages: payload.messages,
    selected_image: payload.selected_image,
    selected_video: payload.selected_video,
    updated_at: new Date().toISOString(),
  });
}
