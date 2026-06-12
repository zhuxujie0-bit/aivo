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
// .team/design-specs/assets-menu-i18n.md §6. Purple #6B4EFF is identical in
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
  accent: string;    // "#6B4EFF" both modes
  accentSoft: string;// "#c4b5ff" / "#5A3FE0"
  danger: string;    // "#ff6b6b" / "#D93838"
  overlay: string;   // "rgba(0,0,0,0.6)" / "rgba(13,13,26,0.45)"
  textAlpha: (o: number) => string;   // `rgba(255,255,255,${o})` / `rgba(26,26,46,${o})`
  borderAlpha: (o: number) => string; // same rgba bases as textAlpha
}

const LANG_KEY = "engintel_lang";
const THEME_KEY = "engintel_theme";

const DARK_TOKENS: ThemeTokens = {
  bg: "#0d0d1a",
  bgDeep: "#060612",
  sidebar: "#111118",
  card: "#1a1a2e",
  cardAlt: "#181826",
  inset: "#14142a",
  border: "#2a2a4a",
  text: "#ffffff",
  accent: "#6B4EFF",
  accentSoft: "#c4b5ff",
  danger: "#ff6b6b",
  overlay: "rgba(0,0,0,0.6)",
  textAlpha: (o: number) => `rgba(255,255,255,${o})`,
  borderAlpha: (o: number) => `rgba(255,255,255,${o})`,
};

const LIGHT_TOKENS: ThemeTokens = {
  bg: "#F2F3F9",
  bgDeep: "#F7F8FC",
  sidebar: "#FFFFFF",
  card: "#FFFFFF",
  cardAlt: "#FFFFFF",
  inset: "#F4F2FF",
  border: "#E9E6FB",
  text: "#1A1A2E",
  accent: "#6B4EFF",
  accentSoft: "#5A3FE0",
  danger: "#D93838",
  overlay: "rgba(13,13,26,0.45)",
  textAlpha: (o: number) => `rgba(26,26,46,${o})`,
  borderAlpha: (o: number) => `rgba(26,26,46,${o})`,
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
  mode: "dark",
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
  const [mode, setModeState] = useState<ThemeMode>("dark");

  // Hydrate persisted preferences after mount (SSR-safe: the server render
  // and first client render both use the zh/dark defaults).
  useEffect(() => {
    try {
      const storedLang = window.localStorage.getItem(LANG_KEY);
      if (isLang(storedLang)) setLangState(storedLang);
      const storedMode = window.localStorage.getItem(THEME_KEY);
      if (isThemeMode(storedMode)) setModeState(storedMode);
    } catch {
      // localStorage unavailable (private mode etc.) — keep defaults
    }
  }, []);

  const setLang = (l: Lang) => {
    setLangState(l);
    try {
      window.localStorage.setItem(LANG_KEY, l);
    } catch {
      // ignore persistence failure
    }
  };

  const setMode = (m: ThemeMode) => {
    setModeState(m);
    try {
      window.localStorage.setItem(THEME_KEY, m);
    } catch {
      // ignore persistence failure
    }
  };

  // Keep the document shell in sync so page edges don't flash the wrong
  // color when scrolling past the React tree.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const tokens = mode === "light" ? LIGHT_TOKENS : DARK_TOKENS;
    document.body.style.backgroundColor = tokens.bg;
    document.documentElement.style.backgroundColor = tokens.bgDeep;
    document.documentElement.setAttribute("data-theme", mode);
  }, [mode]);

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
