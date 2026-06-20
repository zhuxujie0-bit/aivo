"use client";

import { useTheme } from "@/components/uiPrefs";
import { useIsMobile } from "@/hooks/useIsMobile";

// Looping background video for the whole /agent shell (dark mode only). Sits
// fixed behind all page content at 60% opacity over the locked #0d0d1a base —
// additive, no content/color/font changes. Pages that paint their own opaque
// root (create, spokesperson) are made transparent so this shows through.
const APP_BG_VIDEO =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260328_065045_c44942da-53c6-4804-b734-f9e07fc22e08.mp4";

// Client wrapper for the agent shell's <main>. The agent layout is a Server
// Component and can't call useTheme(), so the themed base background lives
// here. tokens.bg flips dark (#0d0d1a) ↔ light (#F2F3F9) so every /agent page
// that doesn't paint its own root inherits the correct theme background.
export default function AgentMain({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const { tokens, mode } = useTheme();
  const isMobile = useIsMobile();
  return (
    <main
      style={{ marginLeft: 85, minHeight: "100dvh", background: tokens.bg }}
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
      <div style={{ position: "relative", zIndex: 1 }}>{children}</div>
    </main>
  );
}
