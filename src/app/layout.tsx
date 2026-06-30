import type { Metadata, Viewport } from "next";
import { UiPrefsProvider } from "@/components/uiPrefs";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export const metadata: Metadata = {
  title: "Aivo — 超级AIGC智能体",
  description: "Aivo Agent Platform for e-commerce sellers",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // suppressHydrationWarning: the anti-flash script below mutates <html>'s
    // data-theme + background before React hydrates, so server/client attributes
    // intentionally differ — silence the (harmless) hydration warning for <html>.
    <html lang="zh" suppressHydrationWarning>
      <head>
        {/* Anti-flash: MUST run before any <link rel="stylesheet"> — an inline
            script is deferred until preceding stylesheets load, so placing it
            after the (render-blocking, remote OSS) font CSS let the browser paint
            the light :root default first → white flash on dark /agent pages.
            First in <head> → executes before first paint, sets data-theme +
            background synchronously from localStorage (default dark). */}
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var m=localStorage.getItem('engintel_theme')||'dark';document.documentElement.setAttribute('data-theme',m);document.documentElement.style.backgroundColor=m==='dark'?'#06070b':'#f5f6f8';}catch(e){}})();` }} />
        {/* Self-hosted Inter + Noto Sans SC, served from our Aliyun OSS bucket in
            Beijing (engintel-assets) — fast for mainland users and not blocked like
            Google Fonts. The CSS's root-relative /fonts/files/*.woff2 URLs resolve
            against the OSS origin it's loaded from. Source of truth: /public/fonts/.
            Swap this host for the China CDN domain (e.g. cdn.szyqai.com) once bound. */}
        <link rel="stylesheet" href="https://engintel-assets.oss-cn-beijing.aliyuncs.com/fonts/fonts.css" />
      </head>
      <body style={{ background: "var(--et-bg)", minHeight: "100vh", width: "100%" }}>
        <UiPrefsProvider>{children}</UiPrefsProvider>
      </body>
    </html>
  );
}
