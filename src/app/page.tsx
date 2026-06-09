import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Inter, Noto_Sans_SC } from "next/font/google";
import EnterpriseHome from "./EnterpriseHome";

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

export default async function Home() {
  const cookieStore = await cookies();
  const auth = cookieStore.get("szyqai_auth");
  if (auth?.value === "valid") redirect("/agent/inspiration");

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
      <style>{`
        .szyq-glow {
          background: linear-gradient(120deg, #ffffff 0%, #ede1ff 20%, #c4a8ff 45%, #9B6BFF 70%, #6B4EFF 100%);
          background-size: 220% auto;
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
          color: transparent;
          animation: szyqShimmer 5s ease-in-out infinite, szyqPulse 3.5s ease-in-out infinite;
          will-change: background-position, filter;
        }
        @keyframes szyqShimmer {
          0%, 100% { background-position: 0% center; }
          50%      { background-position: 100% center; }
        }
        @keyframes szyqPulse {
          0%, 100% { filter: drop-shadow(0 0 14px rgba(107, 78, 255, 0.32)) drop-shadow(0 0 4px rgba(155, 107, 255, 0.4)); }
          50%      { filter: drop-shadow(0 0 32px rgba(155, 107, 255, 0.65)) drop-shadow(0 0 8px rgba(184, 164, 255, 0.5)); }
        }
        @media (prefers-reduced-motion: reduce) {
          .szyq-glow { animation: none; filter: drop-shadow(0 0 20px rgba(155, 107, 255, 0.4)); }
        }
      `}</style>
      <EnterpriseHome />
    </div>
  );
}
