export type ProductImageTranslateMode = "faithful" | "commerce";

export type ProductImageTranslatePromptInput = {
  targetLang?: string;
  mode?: ProductImageTranslateMode | string | null;
  protectedTerms?: string[];
};

export type LayoutRiskInput = {
  sourceText: string;
  translatedText: string;
  boxWidth: number;
  fontSize: number;
};

export type LayoutRisk = {
  protected: boolean;
  expansionRatio: number;
  suggestedLines: number;
  suggestedFontSize: number;
  flags: string[];
};

export const PRODUCT_IMAGE_TRANSLATE_LANGUAGES = [
  { label: "English", value: "English" },
  { label: "日本語", value: "Japanese" },
  { label: "한국어", value: "Korean" },
  { label: "Español", value: "Spanish" },
  { label: "Português", value: "Portuguese" },
  { label: "Français", value: "French" },
  { label: "Deutsch", value: "German" },
  { label: "中文", value: "Chinese" },
] as const;

export const PRODUCT_IMAGE_TRANSLATE_MODES = [
  {
    value: "commerce",
    label: "电商优化",
    labelEn: "Commerce Copy",
    description: "翻译时压缩长句，像跨境商品图文案一样自然。",
    descriptionEn: "Shortens long copy so it reads like native ecommerce creative.",
  },
  {
    value: "faithful",
    label: "忠实翻译",
    labelEn: "Faithful",
    description: "尽量保留原文意思和语气，适合参数、说明类图片。",
    descriptionEn: "Keeps the original meaning and tone, best for specs and instructions.",
  },
] as const;

const BRAND_HINTS = new Set(["aivo", "engintel", "szyqai"]);

const PROTECTED_TEXT_PATTERNS = [
  /^[A-Z0-9][A-Z0-9\-_. ]{1,}$/,
  /^\d+(?:\.\d+)?\s?(g|kg|mg|ml|l|oz|lb|cm|mm|m|inch|in|%)$/i,
  /^(¥|￥|\$|€|£)?\d+(?:\.\d+)?$/,
  /^[A-Z]{1,8}[-_][A-Z0-9]{1,16}$/i,
];

export function normalizeProductTranslateMode(mode?: ProductImageTranslatePromptInput["mode"]): ProductImageTranslateMode {
  return mode === "faithful" ? "faithful" : "commerce";
}

export function normalizeProductTranslateLanguage(targetLang?: string): string {
  const raw = typeof targetLang === "string" ? targetLang.trim() : "";
  const matched = PRODUCT_IMAGE_TRANSLATE_LANGUAGES.find((item) => item.value === raw || item.label === raw);
  return matched?.value || raw || "English";
}

export function normalizeProtectedTerms(terms?: string[]): string[] {
  if (!Array.isArray(terms)) return [];
  const seen = new Set<string>();
  return terms
    .map((term) => term.trim())
    .filter((term) => {
      if (!term || term.length > 60) return false;
      const key = term.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 12);
}

export function shouldProtectProductImageText(text: string): boolean {
  const normalized = text.trim();
  if (!normalized) return false;
  if (BRAND_HINTS.has(normalized.toLowerCase())) return true;
  return PROTECTED_TEXT_PATTERNS.some((pattern) => pattern.test(normalized));
}

function estimateVisualTextWidth(text: string, fontSize: number): number {
  return Array.from(text).reduce((total, char) => {
    if (/\s/.test(char)) return total + fontSize * 0.35;
    if (char.charCodeAt(0) < 128) return total + fontSize * 0.56;
    return total + fontSize;
  }, 0);
}

export function estimateTranslatedTextLayoutRisk(input: LayoutRiskInput): LayoutRisk {
  const safeBoxWidth = Math.max(1, input.boxWidth);
  const safeFontSize = Math.max(10, input.fontSize);
  const protectedTerm = shouldProtectProductImageText(input.sourceText);

  if (protectedTerm) {
    return {
      protected: true,
      expansionRatio: 1,
      suggestedLines: 1,
      suggestedFontSize: safeFontSize,
      flags: ["PROTECTED_TERM"],
    };
  }

  const sourceWidth = Math.max(1, estimateVisualTextWidth(input.sourceText, safeFontSize));
  const translatedWidth = estimateVisualTextWidth(input.translatedText, safeFontSize);
  const expansionRatio = Number((translatedWidth / sourceWidth).toFixed(2));
  const suggestedLines = Math.max(1, Math.ceil(translatedWidth / safeBoxWidth));
  const suggestedFontSize = translatedWidth > safeBoxWidth
    ? Math.max(10, Math.floor((safeFontSize * safeBoxWidth) / translatedWidth))
    : safeFontSize;
  const flags: string[] = [];

  if (expansionRatio >= 1.45) flags.push("TEXT_EXPANDS");
  if (suggestedLines > 1) flags.push("NEEDS_WRAP");
  if (suggestedFontSize < safeFontSize * 0.8) flags.push("FONT_TOO_SMALL");

  return {
    protected: false,
    expansionRatio,
    suggestedLines,
    suggestedFontSize,
    flags: flags.length ? flags : ["OK"],
  };
}

export function buildProductImageTranslatePrompt(input: ProductImageTranslatePromptInput): string {
  const targetLang = normalizeProductTranslateLanguage(input.targetLang);
  const mode = normalizeProductTranslateMode(input.mode);
  const protectedTerms = normalizeProtectedTerms(input.protectedTerms);
  const modeRule = mode === "faithful"
    ? "Use faithful translation: preserve the original meaning, factual details and tone as much as possible."
    : "Use e-commerce optimized translation: rewrite into shorter target-language copy when needed, keeping the selling point natural and conversion-oriented.";
  const protectedRule = protectedTerms.length
    ? `Keep these protected terms unchanged: ${protectedTerms.join(", ")}.`
    : "Keep brand names, logos, SKU/model numbers, product codes, prices, units, weights, percentages and regulatory fixed phrases unchanged unless they are obvious marketing copy.";

  return [
    `Translate visible product-image text into ${targetLang}.`,
    "Do not alter the product, background, layout, lighting, colors or non-text elements.",
    "Only replace readable text/copy/labels in the image.",
    protectedRule,
    modeRule,
    "If the translated text is longer than the source, prefer shorter wording, natural line breaks and subtle font-size adjustment so the text stays inside the original text area.",
    "Match the original typography as closely as possible: font style, weight, color, alignment, spacing and position.",
    "Preserve visual hierarchy for headlines, badges, claims, specifications and small disclaimer text.",
    "Return one polished ecommerce-ready image, not an explanation.",
  ].join(" ");
}
