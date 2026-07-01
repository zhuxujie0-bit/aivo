// ── Input-language detection (single source of truth) ───────────────────────
//
// Product decision (Winston): generated OUTPUT — chat replies, in-image text, the
// prompt the user reads/edits, and spoken video 台词 — ALWAYS matches the user's
// INPUT language. Chinese in → Chinese out; English in → English out. Language is
// NEVER driven by the market / ecomType toggle (that drives aesthetics only).
// When the signal is ambiguous or empty we default to 简体中文, because the user
// base is Chinese sellers.
//
// This centralizes the detection that used to live inline as `/[一-鿿]/.test(...)`
// in /api/expand-prompt, so every server entry point shares one rule.

export type InputLang = "中文" | "English";

// CJK Unified Ideographs (U+4E00–U+9FFF) — covers 简体/繁体 Han. Identical to the
// `[一-鿿]` class the expand-prompt route used inline (一 = U+4E00, 鿿 = U+9FFF).
const HAN = /[一-鿿]/;
const ASCII_LETTER = /[A-Za-z]/;

/**
 * Detect the language the user typed in.
 * - Any Han character anywhere → "中文" (Han presence wins even in mixed text).
 * - Otherwise, if there is at least one ASCII letter → "English".
 * - Otherwise (empty / digits / punctuation only) → "中文" (default for our base).
 */
export function detectLang(text?: string | null): InputLang {
  if (text && HAN.test(text)) return "中文";
  if (text && ASCII_LETTER.test(text)) return "English";
  return "中文";
}

/** Human-readable label used INSIDE prompt instructions ("Write … in ${X}"). */
export function promptLangLabel(lang: InputLang): string {
  return lang === "中文" ? "Simplified Chinese (中文简体)" : "English";
}

/** Convenience: detect + label in one call (used by /api/expand-prompt). */
export function detectPromptLangLabel(text?: string | null): string {
  return promptLangLabel(detectLang(text));
}

/** TemplateLang code ('zh' | 'en') for the orchestration fallback template. */
export function detectTemplateLang(text?: string | null): "zh" | "en" {
  return detectLang(text) === "中文" ? "zh" : "en";
}
