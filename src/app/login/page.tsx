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
  );
}
