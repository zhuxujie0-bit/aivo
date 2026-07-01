"use client";

import { useEffect } from "react";
import { useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";

// Looping background video for the whole /agent shell (dark mode only). Sits
// fixed behind all page content at 60% opacity over the locked #0d0d1a base —
// additive, no content/color/font changes. Pages that paint their own opaque
// root (create, spokesperson) are made transparent so this shows through.
// Self-hosted from public/ → served by the app off the Aliyun ECS (fast in
// China). To move to Aliyun OSS + CDN later, just swap this for the bucket URL.
const APP_BG_VIDEO = "https://engintel-assets.oss-cn-beijing.aliyuncs.com/videos/app-bg.mp4";

// Client wrapper for the agent shell's <main>. The agent layout is a Server
// Component and can't call useTheme(), so the themed base background lives
// here. tokens.bg flips dark (#0d0d1a) ↔ light (#F2F3F9) so every /agent page
// that doesn't paint its own root inherits the correct theme background.
export default function AgentMain({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const { tokens, mode, setMode } = useTheme();
  const isMobile = useIsMobile();

  // First-login default: the logged-in app is DARK unless the user chose
  // otherwise. A brand-new user has no saved theme → default to dark (persisted,
  // so the toggle stays authoritative afterward). Scoped to /agent entry on
  // purpose — the marketing/official site keeps the global light default.
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (window.localStorage.getItem("engintel_theme") === null) setMode("dark");
    } catch {
      // localStorage unavailable (private mode etc.) — leave the default
    }
    // run once on app entry; setMode is idempotent after the first persist
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main
      style={{
        marginLeft: 85,
        minHeight: "100dvh",
        // Light: force the content base to the SAME pure #ffffff the sidebar
        // uses (--et-sidebar / --et-surface) so left nav and right content read
        // as one seamless white — the default --et-bg (#f5f6f8) was a greyer
        // off-white that split the two panels. Dark keeps its global --et-bg
        // token untouched. Scoped inline here → no global token change, nothing
        // else affected.
        background: mode === "light" ? "#ffffff" : "var(--et-bg)",
      }}
      className="agent-main"
    >
      {mode === "dark" && (
        <video
          aria-hidden
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          src={APP_BG_VIDEO}
          style={{
            position: "fixed",
            top: 0,
            // Mobile has no 85px sidebar (.agent-main margin-left:0) → full-width, centered.
            left: isMobile ? 0 : 85,
            width: isMobile ? "100vw" : "calc(100vw - 85px)",
            height: "100dvh",
            objectFit: "cover",
            objectPosition: "center",
            opacity: 0.3,
            zIndex: 0,
            pointerEvents: "none",
          }}
        />
      )}
      {/* Light-mode ambience — the flowing counterpart to the dark-mode aurora.
          Two stacked layers, both fixed behind content, both light-only:
          (1) the SAME app-bg.mp4 nebula video (same framing as dark), rendered
              at very LOW opacity through mix-blend-mode:multiply. multiply
              darkens the white base in proportion to opacity, so opacity is kept
              tiny (0.06) — the flowing violet blobs stay as a faint "若隐若现"
              trace while the field itself reads essentially white, matching the
              pure-white sidebar. A desaturate/brighten filter keeps the trace
              clean lavender, never dirty grey;
          (2) a very-low-alpha CSS glow field (.et-light-ambience in globals.css)
              that slowly breathes to unify the tint and round off the ambience.
          The content base is forced to the SAME #ffffff the sidebar uses (see
          the base <main> below) so left/right whites are seamless.
          Colors are the locked brand purple #6B4EFF (rgb 107,78,255) at very
          low alpha only — no new hue. DARK MODE IS UNTOUCHED: neither layer nor
          its keyframes render when dark, so nothing can leak into the dark
          video branch. */}
      {mode === "light" && (
        <>
          <video
            aria-hidden
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            src={APP_BG_VIDEO}
            style={{
              position: "fixed",
              top: 0,
              left: isMobile ? 0 : 85,
              width: isMobile ? "100vw" : "calc(100vw - 85px)",
              height: "100dvh",
              objectFit: "cover",
              objectPosition: "center",
              opacity: 0.03,
              mixBlendMode: "multiply",
              filter: "saturate(0.7) brightness(1.16)",
              zIndex: 0,
              pointerEvents: "none",
            }}
          />
          <div
            aria-hidden
            className="et-light-ambience"
            style={{
              position: "fixed",
              top: 0,
              left: isMobile ? 0 : 85,
              width: isMobile ? "100vw" : "calc(100vw - 85px)",
              height: "100dvh",
              zIndex: 0,
              pointerEvents: "none",
            }}
          />
        </>
      )}
      <div style={{ position: "relative", zIndex: 1 }}>{children}</div>
    </main>
  );
}
