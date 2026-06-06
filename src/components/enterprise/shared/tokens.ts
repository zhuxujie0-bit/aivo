// Design tokens for the /enterprise route.
// Mirrors the LOCKED ENGINTEL brand from src/app/globals.css.
// New components only — never imported by existing files.

export const tokens = {
  // backgrounds
  bg: "#060612",
  bgDeeper: "#03030a",
  card: "#1a1a2e",
  cardSubtle: "rgba(255,255,255,0.04)",
  sidebar: "#111118",

  // purple system
  purple: "#6B4EFF",
  purpleSoft: "#9B6BFF",
  purpleGlow: "rgba(107, 78, 255, 0.4)",
  purpleGradient: "linear-gradient(135deg, #6B4EFF, #9B6BFF)",

  // cyan accent (existing brand token)
  cyan: "#5FDFDF",
  blue: "#3B82F6",

  // text
  text: "#ffffff",
  textMuted: "rgba(255,255,255,0.72)",
  textSubtle: "rgba(255,255,255,0.5)",
  textFaint: "rgba(255,255,255,0.32)",

  // borders
  border: "rgba(255,255,255,0.08)",
  borderHover: "rgba(107,78,255,0.36)",

  // motion
  ease: "cubic-bezier(0.22, 1, 0.36, 1)",
  easeOut: [0.22, 1, 0.36, 1] as const,
} as const;

export const containerMax = 1280;
export const sectionPaddingY = 128; // matches infimind py-32
export const sectionPaddingYMobile = 72;
