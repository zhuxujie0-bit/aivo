"use client";

import { Suspense } from "react";
import LoginModal from "@/components/Auth/LoginModal";

// The real login surface. The proxy redirects unauthenticated users here.
// It renders the premium split-modal design (`LoginModal`) in full-page mode:
// left auto-rotating carousel + right form (验证码登录 / 微信扫码 / 密码登录),
// reading the `redirect` search param and pushing there on success.
//
// `LoginModal` (asPage) calls `useSearchParams()`, so it must sit inside Suspense.

export default function LoginPage() {
  return (
    // ENGINTEL brand is locked to a dark canvas. The merged redesign defaults to the
    // Vectr LIGHT edition (:root light tokens), which rendered the login surface white.
    // Scope data-theme="dark" here so every --et-* token LoginModal reads (card =
    // --et-surface, inputs = --et-surface-3, text/border/bg) resolves to the dark
    // palette — matching the landing and the app. The carousel image keeps its own
    // dark gradient + white caption (intentional, on the photo).
    <div data-theme="dark" style={{ minHeight: "100dvh", background: "var(--et-bg)" }}>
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
