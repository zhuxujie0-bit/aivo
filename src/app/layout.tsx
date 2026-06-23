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
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Noto+Sans+SC:wght@400;500;700;900&display=swap"
          rel="stylesheet"
        />
      </head>
      <body style={{ background: "var(--et-bg)", minHeight: "100vh", width: "100%" }}>
        <UiPrefsProvider>{children}</UiPrefsProvider>
      </body>
    </html>
  );
}
