import type { Metadata } from "next";
import { Inter, Noto_Sans_SC } from "next/font/google";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  display: "swap",
  variable: "--font-inter",
});

const noto = Noto_Sans_SC({
  subsets: ["latin"],
  weight: ["400", "500", "700", "900"],
  display: "swap",
  variable: "--font-noto",
});

export const metadata: Metadata = {
  title: "SZYQ AI · 为电商而生的 AI 内容生产引擎",
  description:
    "上传产品，AI 自动产出主图、详情页、视频与多平台文案。覆盖小红书、淘宝、Shopee、TikTok Shop 等主流电商平台。",
};

export default function EnterpriseLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div
      className={`${inter.variable} ${noto.variable}`}
      style={{
        background: "#060612",
        color: "#ffffff",
        fontFamily: "var(--font-inter), var(--font-noto), 'Noto Sans SC', system-ui, sans-serif",
        minHeight: "100vh",
        overflowX: "hidden",
      }}
    >
      {children}
    </div>
  );
}
