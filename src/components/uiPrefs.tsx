"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

// ---------------------------------------------------------------------------
// Shared UI preferences: language (zh/en) + theme (dark/light).
// Light palette is the Winston-approved brand exception documented in
// .team/design-specs/assets-menu-i18n.md §6. Purple var(--et-accent) is identical in
// both modes. Defaults are zh/dark and the server render always produces
// them (localStorage is read only after mount — no hydration mismatch).
// ---------------------------------------------------------------------------

export type Lang = "zh" | "en";
export type ThemeMode = "dark" | "light";

export interface ThemeTokens {
  bg: string;        // dark "#0d0d1a"  / light "#F2F3F9"
  bgDeep: string;    // "#060612" / "#F7F8FC"
  sidebar: string;   // "#111118" / "#FFFFFF"
  card: string;      // "#1a1a2e" / "#FFFFFF"
  cardAlt: string;   // "#181826" / "#FFFFFF"
  inset: string;     // "#14142a" / "#F4F2FF"
  border: string;    // "#2a2a4a" / "#E9E6FB"
  text: string;      // "#ffffff" / "#1A1A2E"
  accent: string;    // "var(--et-accent)" both modes
  accentSoft: string;// "#c4b5ff" / "#5A3FE0"
  danger: string;    // "#ff6b6b" / "#D93838"
  overlay: string;   // "rgba(0,0,0,0.6)" / "rgba(13,13,26,0.45)"
  textAlpha: (o: number) => string;   // `rgba(255,255,255,${o})` / `rgba(26,26,46,${o})`
  borderAlpha: (o: number) => string; // same rgba bases as textAlpha
}

const LANG_KEY = "engintel_lang";
const THEME_KEY = "engintel_theme";

// Dark tokens migrated to the Vectr-neutral graphite system (matches the
// :root --et-* values in globals.css). Surfaces are neutral; purple accent +
// danger retained. White-based alpha helpers are correct for off-white-on-dark.
const DARK_TOKENS: ThemeTokens = {
  bg: "#0a0a0c",
  bgDeep: "#060607",
  sidebar: "#121214",
  card: "#121214",
  cardAlt: "#1a1a1e",
  inset: "#1a1a1e",
  border: "#26262d",
  text: "#f4f4f5",
  accent: "var(--et-accent)",
  accentSoft: "#c4b5ff",
  danger: "#ff6b6b",
  overlay: "rgba(0,0,0,0.6)",
  textAlpha: (o: number) => `rgba(255,255,255,${o})`,
  borderAlpha: (o: number) => `rgba(255,255,255,${o})`,
};

// Aligned with the globals.css :root light palette (neutral graphite-grey, no
// lavender tints). These feed in-app components via useTheme().tokens.
const LIGHT_TOKENS: ThemeTokens = {
  bg: "#eef0f4",
  bgDeep: "#e4e7ee",
  sidebar: "#ffffff",
  card: "#ffffff",
  cardAlt: "#f4f5f8",
  // inset = tinted well behind inputs / stepper dots / meta chips. Kept a soft
  // tint (not pure white) so it still separates from the white panel; actual
  // text inputs are lifted to pure-white via the .et-input-light class.
  inset: "#f1f2f6",
  // clearly-visible neutral hairline (≈ #D4D7DE) — was a near-invisible #e3e5ea.
  border: "#d4d7de",
  text: "#14151a",
  accent: "var(--et-accent)",
  accentSoft: "#5A3FE0",
  danger: "#D93838",
  overlay: "rgba(20,21,26,0.45)",
  // Light-mode text-alpha remap (contrast fix — dark mode untouched).
  // Near-black ink over white composites much lighter than white-over-dark:
  // a raw 0.45 alpha yields only ~3:1 and 0.3 ~2:1 — secondary labels, nav
  // items and captions were near-invisible. We lift the *mid* band (the text
  // range 0.15–0.75) toward WCAG AA while leaving:
  //   • very low alphas (≤0.15) untouched — those are fills/wells, not text
  //   • high alphas (≥0.75) untouched — already strong body/primary text
  // Result: 0.3→~0.56 (4.2:1), 0.45→~0.63 (5.3:1), 0.5→~0.65 (5.7:1). Monotonic,
  // so hierarchy (faint < subtle < muted) is preserved, just readable.
  textAlpha: (o: number) => {
    let a = o;
    if (o > 0.15 && o < 0.75) {
      const t = (o - 0.15) / (0.75 - 0.15);
      a = 0.5 + t * (0.75 - 0.5);
    }
    return `rgba(20,21,26,${a})`;
  },
  borderAlpha: (o: number) => `rgba(20,21,26,${o})`,
};

interface UiPrefsContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  mode: ThemeMode;
  setMode: (m: ThemeMode) => void;
}

// Default value doubles as the safe fallback when a consumer renders outside
// the provider — hooks return zh/dark defaults and never throw.
const DEFAULT_VALUE: UiPrefsContextValue = {
  lang: "zh",
  setLang: () => {},
  mode: "light",
  setMode: () => {},
};

const UiPrefsContext = createContext<UiPrefsContextValue>(DEFAULT_VALUE);

function isLang(v: unknown): v is Lang {
  return v === "zh" || v === "en";
}

function isThemeMode(v: unknown): v is ThemeMode {
  return v === "dark" || v === "light";
}

export function UiPrefsProvider({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const [lang, setLangState] = useState<Lang>("zh");
  // Light-first: the site moved to the Vectr light theme. `:root` in globals.css
  // is light, so defaulting here to "light" keeps the runtime in sync (a "dark"
  // default would force data-theme="dark" on mount and flip the whole UI back to
  // graphite — the bug behind the "black-purple background" report).
  const [mode, setModeState] = useState<ThemeMode>("light");

  // Hydrate persisted preferences after mount. Also syncs data-theme here
  // (not in a separate [mode] effect) to avoid overwriting the anti-flash
  // script's value with the SSR "light" default before localStorage is read.
  useEffect(() => {
    try {
      const storedLang = window.localStorage.getItem(LANG_KEY);
      if (isLang(storedLang)) setLangState(storedLang);
      const storedMode = window.localStorage.getItem(THEME_KEY);
      if (isThemeMode(storedMode)) {
        setModeState(storedMode);
        document.documentElement.setAttribute("data-theme", storedMode);
      }
      // If no stored mode, the anti-flash script's value already stands — don't touch it.
    } catch {
      // localStorage unavailable — keep defaults
    }
  }, []);

  const setLang = (l: Lang) => {
    setLangState(l);
    try {
      window.localStorage.setItem(LANG_KEY, l);
    } catch {}
  };

  const setMode = (m: ThemeMode) => {
    setModeState(m);
    document.documentElement.setAttribute("data-theme", m);
    try {
      window.localStorage.setItem(THEME_KEY, m);
    } catch {}
  };

  const value = useMemo<UiPrefsContextValue>(
    () => ({ lang, setLang, mode, setMode }),
    [lang, mode]
  );

  return (
    <UiPrefsContext.Provider value={value}>{children}</UiPrefsContext.Provider>
  );
}

export function useI18n(): {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (zh: string, en: string) => string;
} {
  const { lang, setLang } = useContext(UiPrefsContext);
  return useMemo(
    () => ({
      lang,
      setLang,
      t: (zh: string, en: string) => (lang === "zh" ? zh : en),
    }),
    [lang, setLang]
  );
}

export function useTheme(): {
  mode: ThemeMode;
  setMode: (m: ThemeMode) => void;
  tokens: ThemeTokens;
} {
  const { mode, setMode } = useContext(UiPrefsContext);
  return useMemo(
    () => ({
      mode,
      setMode,
      tokens: mode === "light" ? LIGHT_TOKENS : DARK_TOKENS,
    }),
    [mode, setMode]
  );
}
