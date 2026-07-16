"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BG, PURPLE, PURPLE_LITE, FONT, MUTED } from "@/components/Admin/ui";

const NAV: { href: string; label: string; icon: string }[] = [
  { href: "/admin", label: "仪表盘", icon: "▦" },
  { href: "/admin/users", label: "用户管理", icon: "◉" },
  { href: "/admin/credits", label: "算力管理", icon: "✦" },
  { href: "/admin/models", label: "模型管理", icon: "◈" },
  { href: "/admin/media-providers", label: "AI 模型接入", icon: "◇" },
  { href: "/admin/llm-config", label: "LLM 模型配置", icon: "⚙" },
  { href: "/admin/prompt-templates", label: "兜底提示词", icon: "✎" },
  { href: "/admin/model-health", label: "模型健康", icon: "♥" },
  { href: "/admin/api-keys", label: "接入方式", icon: "⚿" },
  { href: "/admin/packages", label: "订阅情况", icon: "▤" },
  { href: "/admin/enterprises", label: "企业账号", icon: "▣" },
  { href: "/admin/withdrawals", label: "提现审核", icon: "¥" },
  { href: "/admin/official-leads", label: "了解产品线索", icon: "☎" },
  { href: "/admin/site-content", label: "官网内容", icon: "❖" },
  { href: "/admin/showcase", label: "展示画廊", icon: "▩" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  // 登录页不套后台外壳。
  if (pathname === "/admin/login") {
    return <div data-theme="dark" style={{ fontFamily: FONT, minHeight: "100dvh", background: BG }}>{children}</div>;
  }

  const logout = async () => {
    await fetch("/api/admin/auth", { method: "DELETE" }).catch(() => {});
    router.push("/admin/login");
  };

  return (
    <div
      data-theme="dark"
      style={{
        display: "flex",
        minHeight: "100dvh",
        background: BG,
        fontFamily: FONT,
        color: "#fff",
      }}
    >
      {/* Sidebar */}
      <aside
        style={{
          width: 230,
          flexShrink: 0,
          background: "linear-gradient(180deg, #0a0c12 0%, #10131b 100%)",
          borderRight: "1px solid rgba(255,255,255,0.08)",
          padding: "24px 16px",
          display: "flex",
          flexDirection: "column",
          position: "sticky",
          top: 0,
          height: "100dvh",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 8px 24px" }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 9,
              background: "linear-gradient(135deg,#6B4EFF,#9B6BFF)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 800,
              fontSize: 16,
            }}
          >
            E
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 15, fontWeight: 800 }}>ENGINTEL</span>
            <span style={{ fontSize: 11, color: MUTED }}>管理控制台</span>
          </div>
        </div>

        <nav style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1 }}>
          {NAV.map((item) => {
            const active = item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 11,
                  padding: "10px 12px",
                  borderRadius: 10,
                  fontSize: 14,
                  fontWeight: 600,
                  textDecoration: "none",
                  color: active ? "#fff" : "rgba(245,247,252,0.72)",
                  background: active ? "linear-gradient(135deg, rgba(109,124,255,0.26), rgba(176,164,255,0.18))" : "transparent",
                  border: active ? "1px solid rgba(139,139,255,0.4)" : "1px solid transparent",
                }}
              >
                <span
                  style={{
                    color: active ? PURPLE_LITE : "rgba(245,247,252,0.52)",
                    fontSize: 13,
                    width: 16,
                    textAlign: "center",
                  }}
                >
                  {item.icon}
                </span>
                {item.label}
              </Link>
            );
          })}
        </nav>

        <button
          onClick={logout}
          style={{
            marginTop: 16,
            padding: "10px 12px",
            borderRadius: 10,
            fontSize: 13,
            fontWeight: 600,
            color: "rgba(245,247,252,0.72)",
            background: "rgba(255,255,255,0.02)",
            border: "1px solid rgba(255,255,255,0.1)",
            cursor: "pointer",
            fontFamily: FONT,
            textAlign: "left",
          }}
        >
          退出登录
        </button>
      </aside>

      {/* Main */}
      <main style={{ flex: 1, padding: "32px 40px", maxWidth: 1280, width: "100%" }}>{children}</main>

      <style>{`a:focus-visible, button:focus-visible { outline: 2px solid ${PURPLE}; outline-offset: 2px; }`}</style>
    </div>
  );
}
