// MiniMax (speech-02-hd) preset voice ids + Chinese labels for the wizard's
// 音色 picker. These ids are MiniMax's built-in voices and are passed verbatim
// as voice_setting.voice_id. A cloned voice (custom_voice_id from
// /api/voice-clone) is used the same way — it just isn't in this list.
//
// Kept tiny + curated (MVP). Source of truth so the FE never hardcodes ids.

export interface TtsVoice {
  id: string;
  label: string; // 中文 label shown in the picker
  gender: "male" | "female";
}

export const TTS_VOICES: TtsVoice[] = [
  { id: "Chinese (Mandarin)_Warm_Girl", label: "女声 · 亲和", gender: "female" },
  { id: "Chinese (Mandarin)_Lovely_Girl", label: "女声 · 甜美", gender: "female" },
  { id: "Chinese (Mandarin)_Gentleman", label: "男声 · 沉稳", gender: "male" },
  { id: "Chinese (Mandarin)_Warm_Bestie", label: "女声 · 闺蜜", gender: "female" },
  { id: "Chinese (Mandarin)_Male_Announcer", label: "男声 · 播音", gender: "male" },
  { id: "Chinese (Mandarin)_Sweet_Lady", label: "女声 · 温柔", gender: "female" },
];

export const DEFAULT_VOICE_ID = TTS_VOICES[0].id;

export function isPresetVoice(id: string): boolean {
  return TTS_VOICES.some((v) => v.id === id);
}
