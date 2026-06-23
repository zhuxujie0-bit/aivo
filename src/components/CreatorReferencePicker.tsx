"use client";

import {
  CREATOR_REFERENCES_CN,
  CREATOR_REFERENCES_EN,
} from "@/lib/video-realism";
import { useI18n, useTheme } from "@/components/uiPrefs";

interface CreatorReferencePickerProps {
  value: string;
  onChange: (next: string) => void;
  ecomType: "domestic" | "international" | string;
}

// Inline button-row picker that mirrors the video model picker pattern
// in src/app/agent/inspiration/page.tsx (around line 1986-2006).
// Shows CN presets when ecomType=domestic, EN presets when international.
export function CreatorReferencePicker({
  value,
  onChange,
  ecomType,
}: CreatorReferencePickerProps) {
  const { t } = useI18n();
  const { tokens } = useTheme();
  const isDomestic = ecomType === "domestic";
  const presetMap = isDomestic ? CREATOR_REFERENCES_CN : CREATOR_REFERENCES_EN;
  const presets = Object.values(presetMap);

  const labelStyle: React.CSSProperties = {
    fontSize: 11,
    color: tokens.textAlpha(0.42),
    fontWeight: 600,
    marginBottom: 8,
    fontFamily: "'Noto Sans SC', sans-serif",
  };

  const buttonBase: React.CSSProperties = {
    padding: "5px 12px",
    borderRadius: 8,
    fontSize: 12,
    cursor: "pointer",
    fontFamily: "'Noto Sans SC', sans-serif",
    transition: "all 0.15s",
  };

  return (
    <div style={{ marginBottom: 14 }}>
      <div style={labelStyle}>
        {t("创作者参考", "Creator Reference")}{" "}
        <span
          style={{
            fontWeight: 400,
            color: tokens.textAlpha(0.28),
            fontSize: 10,
            marginLeft: 4,
          }}
        >
          {t("(Higgsfield 级真实感)", "(Higgsfield-grade realism)")}
        </span>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {/* None / 无 — clears the preset */}
        <button
          onClick={() => onChange("")}
          style={{
            ...buttonBase,
            background:
              value === "" ? "rgba(var(--et-accent-rgb),0.2)" : tokens.textAlpha(0.04),
            border: `1px solid ${value === "" ? "rgba(var(--et-accent-rgb),0.6)" : tokens.borderAlpha(0.08)}`,
            color: value === "" ? tokens.accentSoft : tokens.textAlpha(0.38),
          }}
        >
          {isDomestic ? "无" : "None"}
        </button>
        {presets.map((p) => {
          const active = value === p.id;
          return (
            <button
              key={p.id}
              onClick={() => onChange(p.id)}
              style={{
                ...buttonBase,
                background: active
                  ? "rgba(var(--et-accent-rgb),0.2)"
                  : tokens.textAlpha(0.04),
                border: `1px solid ${active ? "rgba(var(--et-accent-rgb),0.6)" : tokens.borderAlpha(0.08)}`,
                color: active ? tokens.accentSoft : tokens.textAlpha(0.38),
              }}
            >
              {p.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
