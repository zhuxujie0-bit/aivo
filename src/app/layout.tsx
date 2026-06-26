import type { Metadata, Viewport } from "next";
import { UiPrefsProvider } from "@/components/uiPrefs";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export const metadata: Metadata = {
  title: "Engintel — 超级卖家首选AI设计师",
  description: "Engintel Agent Platform for e-commerce sellers",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh">
      <head>
        {/* Self-hosted Inter + Noto Sans SC — served from our own origin instead
            of Google Fonts (blocked/throttled in mainland China). Same families/
            weights, same unicode-range subsetting, so the browser still lazy-loads
            only the glyph slices a page uses. Files live in /public/fonts/. */}
        <link rel="stylesheet" href="/fonts/fonts.css" />
      </head>
      <body style={{ background: "var(--et-bg)", minHeight: "100vh", width: "100%" }}>
        <UiPrefsProvider>{children}</UiPrefsProvider>
      </body>
    </html>
  );
}
