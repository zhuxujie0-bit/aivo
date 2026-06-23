// Design tokens for the /enterprise route.
// Mirrors the LOCKED ENGINTEL brand from src/app/globals.css.
// New components only — never imported by existing files.

// Vectr-neutral edition: keys are unchanged so every enterprise/* component
// updates in place — values now point at the CSS-variable design system in
// globals.css (:root --et-*). Surfaces are graphite-neutral; purple is kept as
// a sparing accent. Re-pointing this file restyles the whole landing at once.
export const tokens = {
  // backgrounds
  bg: "var(--et-bg)",
  bgDeeper: "var(--et-bg-deep)",
  card: "var(--et-surface)",
  cardSubtle: "var(--et-surface-2)",
  sidebar: "var(--et-surface)",

  // accent system (purple — used sparingly)
  purple: "var(--et-accent)",
  purpleSoft: "var(--et-accent-soft)",
  purpleGlow: "var(--et-accent-glow)",
  purpleGradient: "var(--et-accent-gradient)",

  // legacy secondary accents — retained for API compatibility, now muted toward
  // the monochrome direction (cards no longer fan out into cyan/blue rainbows).
  cyan: "var(--et-accent-soft)",
  blue: "var(--et-accent)",

  // text
  text: "var(--et-text)",
  textMuted: "var(--et-text-muted)",
  textSubtle: "var(--et-text-subtle)",
  textFaint: "var(--et-text-faint)",

  // borders
  border: "var(--et-border)",
  borderHover: "var(--et-border-strong)",

  // motion
  ease: "cubic-bezier(0.22, 1, 0.36, 1)",
  easeOut: [0.22, 1, 0.36, 1] as const,
} as const;

export const containerMax = 1280;
export const sectionPaddingY = 128; // matches infimind py-32
export const sectionPaddingYMobile = 72;
