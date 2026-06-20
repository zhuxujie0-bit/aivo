import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import EnterpriseHome from "./EnterpriseHome";

// 字体改由 layout.tsx 的 <link>（Google Fonts）在运行时加载 'Noto Sans SC'，
// 不在此处用 next/font/google 做构建期拉取——代理环境下 Turbopack 拉字体会失败
// 并连累所有路由 500（@vercel/turbopack-next/internal/font/google/font 解析失败）。

export const metadata: Metadata = {
  title: "SZYQ AI · 为电商而生的 AI 内容生产引擎",
  description:
    "上传产品，AI 自动产出主图、详情页、视频与多平台文案。覆盖小红书、淘宝、Shopee、TikTok Shop 等主流电商平台。",
};

// 根路由按「域名」分流（同一套 Next 应用挂在多个域名上）：
//  · 已登录用户            → 进入应用 /agent/inspiration（原行为不变）
//  · 裸营销域 szyqai.com   → 重定向到母公司官网首页 /official（Veldara 改版）
//  · 其余域（engintel.szyqai.com 等）→ 保留 SZYQ-AI 产品落地页 <EnterpriseHome />。
//    关键：「进入 SZYQ AI →」按钮指向 https://engintel.szyqai.com，其根路由必须仍是
//    SZYQ 产品页，绝不能跟着裸域一起跳去 /official（否则按钮会绕回官网）。
export default async function Home() {
  const cookieStore = await cookies();
  const auth = cookieStore.get("szyqai_auth");
  if (auth?.value === "valid") redirect("/agent/inspiration");

  const host = (await headers()).get("host")?.toLowerCase() ?? "";
  const isBareMarketing = host === "szyqai.com" || host === "www.szyqai.com";
  if (isBareMarketing) redirect("/official");

  return (
    <div
      style={{
        background: "#060612",
        color: "#ffffff",
        fontFamily: "'Noto Sans SC', system-ui, sans-serif",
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
