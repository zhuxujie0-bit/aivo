import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import EnterpriseHome from "./EnterpriseHome";

// 字体改由 layout.tsx 的 <link>（Google Fonts）在运行时加载 'Noto Sans SC'，
// 不在此处用 next/font/google 做构建期拉取——代理环境下 Turbopack 拉字体会失败
// 并连累所有路由 500（@vercel/turbopack-next/internal/font/google/font 解析失败）。

export const metadata: Metadata = {
  title: "AIVO · 为电商而生的 AI 内容生产引擎",
  description:
    "上传产品，AI 自动产出主图、详情页、视频与多平台文案。覆盖小红书、淘宝、Shopee、TikTok Shop 等主流电商平台。",
};

// 根路由按「域名」分流（同一套 Next 应用挂在多个域名上）：
//  · 已登录用户            → 进入应用 /agent/inspiration（原行为不变）
//  · 裸营销域 szyqai.com   → 重定向到母公司官网首页 /official（Veldara 改版）
//  · 其余域（aivo.szyqai.com / engintel.szyqai.com 等）→ 保留 SZYQ-AI 产品落地页 <EnterpriseHome />。
//    关键：「进入 AIVO →」按钮指向 https://aivo.szyqai.com，其根路由必须仍是
//    AIVO 产品页，绝不能跟着裸域一起跳去 /official（否则按钮会绕回官网）。
export default async function Home() {
  const cookieStore = await cookies();
  const auth = cookieStore.get("szyqai_auth");
  if (auth?.value === "valid") redirect("/agent/inspiration");

  const host = (await headers()).get("host")?.toLowerCase() ?? "";
  const isBareMarketing = host === "szyqai.com" || host === "www.szyqai.com";
  if (isBareMarketing) redirect("/official");

  return (
    <div
      // ENGINTEL brand is locked to a DARK canvas (#0d0d1a family) — the AIVO
      // product landing renders dark, not the Vectr light edition. `data-theme="dark"`
      // re-points every --et-* token to the dark palette for this whole subtree, and
      // the opaque dark background (var(--et-bg) now resolves dark) covers the global
      // light aurora (body::before) / html fallback so nothing bleeds through the
      // transparent hero. The fixed circuit canvas still shows (it's a descendant,
      // painted above this background). Scoped here → other routes (/official, /login,
      // /admin) keep their own themes untouched.
      data-theme="dark"
      style={{
        background: "var(--et-bg)",
        color: "var(--et-text)",
        fontFamily: "var(--et-font)",
        minHeight: "100vh",
        overflowX: "hidden",
      }}
    >
      <style>{`
        .szyq-glow {
          /* Saturated indigo→violet glass headline. On the light canvas the band
             stays fully chromatic (no white stop, which would vanish on white)
             with a brighter periwinkle highlight sweeping through the middle. */
          background: linear-gradient(120deg, #6366f1 0%, #7c6df2 24%, #a78bfa 50%, #7c6df2 76%, #6366f1 100%);
          background-size: 220% auto;
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
          color: transparent;
          animation: szyqShimmer 6s ease-in-out infinite, szyqPulse 4s ease-in-out infinite;
          will-change: background-position, filter;
        }
        /* Dark islands (e.g. the final CTA band) get the luminous edition back —
           a bright sheen reads correctly on near-black. */
        [data-theme='dark'] .szyq-glow {
          background: linear-gradient(120deg, #8b8bff 0%, #a9b2ff 26%, #ffffff 50%, #b0a4ff 74%, #6d7cff 100%);
          background-size: 220% auto;
          -webkit-background-clip: text;
          background-clip: text;
        }
        @keyframes szyqShimmer {
          0%, 100% { background-position: 0% center; }
          50%      { background-position: 100% center; }
        }
        @keyframes szyqPulse {
          0%, 100% { filter: drop-shadow(0 1px 1px rgba(var(--et-ink-rgb), 0.10)) drop-shadow(0 0 12px rgba(var(--et-accent-rgb), 0.18)); }
          50%      { filter: drop-shadow(0 1px 1px rgba(var(--et-ink-rgb), 0.14)) drop-shadow(0 0 22px rgba(var(--et-accent-rgb), 0.30)); }
        }
        @media (prefers-reduced-motion: reduce) {
          .szyq-glow { animation: none; filter: drop-shadow(0 0 12px rgba(var(--et-accent-rgb), 0.2)); }
        }
      `}</style>
      <EnterpriseHome />
    </div>
  );
}
