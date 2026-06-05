import Link from "next/link";
import { LogoMark } from "@/components/Logo";

export default function NotFound() {
  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#0d0d1a",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: 32,
        textAlign: "center",
      }}
    >
      {/* Isometric 404 */}
      <div
        style={{
          position: "relative",
          marginBottom: 32,
          width: 280,
          height: 160,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <span
          style={{
            fontSize: 100,
            fontWeight: "900",
            color: "transparent",
            WebkitTextStroke: "2px rgba(107,78,255,0.3)",
            letterSpacing: -4,
            userSelect: "none",
          }}
        >
          404
        </span>
        <span
          style={{
            position: "absolute",
            fontSize: 100,
            fontWeight: "900",
            color: "transparent",
            WebkitTextStroke: "2px rgba(155,107,255,0.15)",
            letterSpacing: -4,
            transform: "translate(4px, 4px)",
            userSelect: "none",
          }}
        >
          404
        </span>
      </div>

      <h1 style={{ fontSize: 24, fontWeight: "700", color: "#fff", marginBottom: 10 }}>
        404错误！
      </h1>
      <p style={{ fontSize: 15, fontWeight: "700", color: "#fff", marginBottom: 8 }}>
        找不到网页！
      </p>
      <p style={{ fontSize: 13, color: "rgba(255,255,255,0.4)", marginBottom: 32, maxWidth: 360, lineHeight: 1.7 }}>
        很抱歉，您访问的页面不存在。可能已被删除、移动或从未存在过。
      </p>

      <Link href="/" style={{ textDecoration: "none" }}>
        <button
          style={{
            padding: "12px 32px",
            borderRadius: 999,
            background: "linear-gradient(135deg, #6B4EFF, #9B6BFF)",
            border: "none",
            color: "#fff",
            fontSize: 15,
            fontWeight: "700",
            cursor: "pointer",
            boxShadow: "0 4px 20px rgba(107,78,255,0.4)",
          }}
        >
          返回首页
        </button>
      </Link>

      {/* Logo */}
      <div style={{ marginTop: 40, opacity: 0.35 }}>
        <LogoMark size={56} />
      </div>
    </div>
  );
}
