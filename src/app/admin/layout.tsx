"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BG, PANEL, PURPLE, PURPLE_LITE, FONT, MUTED, BORDER } from "@/components/Admin/ui";

const NAV: { href: string; label: string; icon: string }[] = [
  { href: "/admin", label: "仪表盘", icon: "▦" },
  { href: "/admin/users", label: "用户管理", icon: "◉" },
  { href: "/admin/credits", label: "算力管理", icon: "✦" },
  { href: "/admin/models", label: "模型管理", icon: "◈" },
  { href: "/admin/llm-config", label: "LLM 模型配置", icon: "⚙" },
  { href: "/admin/prompt-templates", label: "兜底提示词", icon: "✎" },
  { href: "/admin/model-health", label: "模型健康", icon: "♥" },
  { href: "/admin/api-keys", label: "接入方式", icon: "⚿" },
  { href: "/admin/packages", label: "订阅情况", icon: "▤" },
  // 「官网内容」编辑已停用（官网内容改由代码内置维护）——入口下线;恢复见 git 历史。
  { href: "/admin/showcase", label: "展示画廊", icon: "▩" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const shellStyle: React.CSSProperties = {
    fontFamily: FONT,
    color: "var(--et-text)",
    colorScheme: "dark",
  };

  // 登录页不套后台外壳。
  if (pathname === "/admin/login") {
    return <div data-theme="dark" style={shellStyle}>{children}</div>;
  }

  const logout = async () => {
    await fetch("/api/admin/auth", { method: "DELETE" }).catch(() => {});
    router.push("/admin/login");
  };

  return (
    <div
      data-theme="dark"
      style={{
        ...shellStyle,
        display: "flex",
        minHeight: "100dvh",
        background: BG,
      }}
    >
      {/* Sidebar */}
      <aside
        style={{
          width: 230,
          flexShrink: 0,
          background: PANEL,
          borderRight: BORDER,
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
              background: "var(--et-accent-gradient)",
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
                  color: active ? "var(--et-text)" : MUTED,
                  background: active ? "var(--et-surface-2)" : "transparent",
                  border: active ? "1px solid var(--et-border-strong)" : "1px solid transparent",
                }}
              >
                <span style={{ color: active ? PURPLE_LITE : MUTED, fontSize: 13, width: 16, textAlign: "center" }}>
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
            color: MUTED,
            background: "transparent",
            border: BORDER,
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
