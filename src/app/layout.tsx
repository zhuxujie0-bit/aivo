import type { Metadata, Viewport } from "next";
import { UiPrefsProvider } from "@/components/uiPrefs";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export const metadata: Metadata = {
  title: "Aivo — 超级aigc智能体",
  description: "Aivo Agent Platform for e-commerce sellers",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh">
      <head>
        {/* Self-hosted Inter + Noto Sans SC, served from our Aliyun OSS bucket in
            Beijing (engintel-assets) — fast for mainland users and not blocked like
            Google Fonts. The CSS's root-relative /fonts/files/*.woff2 URLs resolve
            against the OSS origin it's loaded from. Source of truth: /public/fonts/.
            Swap this host for the China CDN domain (e.g. cdn.szyqai.com) once bound. */}
        <link rel="stylesheet" href="https://engintel-assets.oss-cn-beijing.aliyuncs.com/fonts/fonts.css" />
        {/* Anti-flash: read localStorage before first paint so data-theme is set
            synchronously. Prevents the light→dark flicker on /agent pages. */}
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var m=localStorage.getItem('engintel_theme')||'dark';document.documentElement.setAttribute('data-theme',m);document.documentElement.style.backgroundColor=m==='dark'?'#06070b':'#f5f6f8';}catch(e){}})();` }} />
      </head>
      <body style={{ background: "var(--et-bg)", minHeight: "100vh", width: "100%" }}>
        <UiPrefsProvider>{children}</UiPrefsProvider>
      </body>
    </html>
  );
}
