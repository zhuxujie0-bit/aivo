"use client";

import { Suspense, type CSSProperties } from "react";
import LoginModal from "@/components/Auth/LoginModal";

// The real login surface. The proxy redirects unauthenticated users here.
// It renders the premium split-modal design (`LoginModal`) in full-page mode:
// left auto-rotating carousel + right form (验证码登录 / 微信扫码 / 密码登录),
// reading the `redirect` search param and pushing there on success.
//
// `LoginModal` (asPage) calls `useSearchParams()`, so it must sit inside Suspense.

// ENGINTEL brand dark = a SOLID deep canvas (#0d0d1a), #1a1a2e cards, #6B4EFF purple —
// the look the app has always had. The merged redesign's [data-theme='dark'] is a
// bluer, grayer near-black (#06070b / #0d0f16 / #1a1d28) that reads as "transparent
// gray", not the brand. So keep data-theme="dark" (for the white ink/text ramp) but
// OVERRIDE the surface + accent tokens to the brand values for this subtree. The vars
// cascade into LoginModal (card = --et-surface, inputs = --et-surface-3, focus/button =
// --et-accent), so the whole login renders solid, deep, and on-brand.
const BRAND_DARK: CSSProperties = {
  minHeight: "100dvh",
  background: "#0d0d1a",
  "--et-bg": "#0d0d1a",
  "--et-bg-deep": "#08080f",
  "--et-surface": "#1a1a2e",
  "--et-surface-2": "#15151f",
  "--et-surface-3": "#24243a",
  "--et-accent": "#6B4EFF",
  "--et-accent-soft": "#8b73ff",
  "--et-accent-rgb": "107, 78, 255",
} as CSSProperties;

export default function LoginPage() {
  return (
    <div data-theme="dark" style={BRAND_DARK}>
      <Suspense
        fallback={
          <div
            style={{
              minHeight: "100dvh",
              background: "var(--et-bg)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          />
        }
      >
        <LoginModal asPage />
      </Suspense>
    </div>
  );
}
