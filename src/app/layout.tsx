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
