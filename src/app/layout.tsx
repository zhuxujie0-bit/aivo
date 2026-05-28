import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SZYQAI — 超级卖家首选AI设计师",
  description: "SZYQAI Agent Platform for e-commerce sellers",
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
          href="https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700;900&display=swap"
          rel="stylesheet"
        />
      </head>
      <body style={{ background: "#0d0d1a", minHeight: "100vh" }}>
        {children}
      </body>
    </html>
  );
}
