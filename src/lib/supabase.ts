import { createClient } from "@supabase/supabase-js";

const CONV_ID = "admin";

export function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url === "your_supabase_url_here") return null;
  return createClient(url, key);
}

// ── Conversation (legacy) ────────────────────────────────────────────────────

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

// ── Users ─────────────────────────────────────────────────────────────────────

export interface UserRecord {
  id: string;
  // 短信链路下 phone 恒为非空（createUser(phone) / findUserByPhone 均带 phone）。
  // 微信未绑定用户的 null 情形由该路径自行处理，不经由这些 helper 返回。
  phone: string;
  nickname: string;
  avatar_url: string;
  bio: string;
  credits?: number;
  created_at: string;
  updated_at: string;
}

export async function findUserByPhone(phone: string): Promise<UserRecord | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  // maybeSingle: 0 行返回 null（不抛 PostgREST PGRST116 错误）
  const { data } = await supabase
    .from("users")
    .select("*")
    .eq("phone", phone)
    .maybeSingle();
  return data ?? null;
}

export async function findUserById(id: string): Promise<UserRecord | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data } = await supabase
    .from("users")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  return data ?? null;
}

export async function createUser(phone: string): Promise<UserRecord | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data } = await supabase
    .from("users")
    .insert({ phone, nickname: "", avatar_url: "", bio: "" })
    .select("*")
    .single();
  return data ?? null;
}

export async function updateUserProfile(
  id: string,
  fields: { nickname?: string; avatar_url?: string; bio?: string },
): Promise<UserRecord | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (fields.nickname !== undefined) patch.nickname = fields.nickname;
  if (fields.avatar_url !== undefined) patch.avatar_url = fields.avatar_url;
  if (fields.bio !== undefined) patch.bio = fields.bio;
  const { data } = await supabase
    .from("users")
    .update(patch)
    .eq("id", id)
    .select("*")
    .single();
  return data ?? null;
}

// ── SMS Codes ────────────────────────────────────────────────────────────────

export interface SmsCodeRecord {
  id: string;
  phone: string;
  code: string;
  expires_at: string;
  used: boolean;
}

export async function saveSmsCode(phone: string, code: string): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase) return false;
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString(); // 5 min
  const { error } = await supabase
    .from("sms_codes")
    .insert({ phone, code, expires_at: expiresAt, used: false });
  return !error;
}

export async function verifySmsCode(
  phone: string,
  code: string,
): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase) return false;
  const now = new Date().toISOString();
  const { data } = await supabase
    .from("sms_codes")
    .select("id")
    .eq("phone", phone)
    .eq("code", code)
    .eq("used", false)
    .gt("expires_at", now)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!data) return false;

  // Mark as used
  await supabase
    .from("sms_codes")
    .update({ used: true })
    .eq("id", data.id);

  return true;
}

export async function getLastSmsCodeTime(phone: string): Promise<string | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data } = await supabase
    .from("sms_codes")
    .select("created_at")
    .eq("phone", phone)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.created_at ?? null;
}
