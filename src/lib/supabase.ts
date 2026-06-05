import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export const supabase = createClient(url, key);

const CONV_ID = "admin";

export async function loadConversation() {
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
  await supabase.from("conversations").upsert({
    id: CONV_ID,
    messages: payload.messages,
    selected_image: payload.selected_image,
    selected_video: payload.selected_video,
    updated_at: new Date().toISOString(),
  });
}
