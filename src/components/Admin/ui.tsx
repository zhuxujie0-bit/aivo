"use client";

import React from "react";
import { useEffect, useState } from "react";

// ── Vectr-neutral design tokens (mapped to globals.css :root vars) ──
export const BG = "var(--et-bg)";
export const PANEL = "var(--et-surface)";
export const CARD = "var(--et-surface)";
// These four feed inline SVG charts (fill=/stroke={...}) where CSS var() does
// NOT resolve — keep them as literal values matching the --et-* tokens.
export const PURPLE = "#6366f1";
export const PURPLE_LITE = "#8f7cff";
export const MUTED = "rgba(244,244,245,0.64)";
export const MUTED_2 = "rgba(244,244,245,0.42)";
export const FONT = "'Noto Sans SC', 'PingFang SC', sans-serif";
export const BORDER = "1px solid var(--et-border)";

export const fenToYuan = (fen: number): string => `¥${(fen / 100).toFixed(2)}`;

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function Card({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div
      style={{
        background: CARD,
        border: BORDER,
        borderRadius: 16,
        padding: 20,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export function StatCard({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <span style={{ fontSize: 13, color: MUTED }}>{label}</span>
      <span style={{ fontSize: 28, fontWeight: 800, color: accent ? PURPLE_LITE : "var(--et-text)", lineHeight: 1.1 }}>
        {value}
      </span>
    </Card>
  );
}

export function Button({
  children,
  onClick,
  variant = "primary",
  disabled,
  small,
  type = "button",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: "primary" | "ghost" | "danger";
  disabled?: boolean;
  small?: boolean;
  type?: "button" | "submit";
}) {
  const bg =
    variant === "primary"
      ? "var(--et-accent)"
      : variant === "danger"
      ? "rgba(255,77,79,0.12)"
      : "var(--et-surface-3)";
  const color = variant === "danger" ? "#ff6b6b" : variant === "ghost" ? "var(--et-text)" : "#fff";
  const border =
    variant === "ghost"
      ? "1px solid var(--et-border-strong)"
      : variant === "danger"
      ? "1px solid rgba(255,77,79,0.4)"
      : "none";
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      style={{
        padding: small ? "6px 12px" : "10px 18px",
        borderRadius: 10,
        fontSize: small ? 12 : 14,
        fontWeight: 600,
        fontFamily: FONT,
        color,
        background: bg,
        border,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </button>
  );
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      style={{
        padding: "9px 12px",
        borderRadius: 10,
        background: "var(--et-surface-3)",
        border: BORDER,
        color: "var(--et-text)",
        fontSize: 14,
        fontFamily: FONT,
        outline: "none",
        ...props.style,
      }}
    />
  );
}

export function Badge({ kind, children }: { kind: "ok" | "warn" | "bad" | "muted"; children: React.ReactNode }) {
  const map = {
    ok: { bg: "var(--et-accent-glow)", color: PURPLE_LITE },
    warn: { bg: "rgba(255,176,32,0.14)", color: "#ffb020" },
    bad: { bg: "rgba(255,77,79,0.14)", color: "#ff6b6b" },
    muted: { bg: "var(--et-surface-3)", color: MUTED },
  }[kind];
  return (
    <span
      style={{
        padding: "3px 9px",
        borderRadius: 7,
        fontSize: 11,
        fontWeight: 600,
        background: map.bg,
        color: map.color,
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </span>
  );
}

// ── Table primitives ──
export function Table({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ overflowX: "auto", border: BORDER, borderRadius: 14 }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 640 }}>
        {children}
      </table>
    </div>
  );
}

export function Th({ children, style }: { children?: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <th
      style={{
        textAlign: "left",
        padding: "12px 14px",
        color: MUTED,
        fontWeight: 600,
        fontSize: 12,
        background: PANEL,
        borderBottom: BORDER,
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {children}
    </th>
  );
}

export function Td({ children, style }: { children?: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <td
      style={{
        padding: "12px 14px",
        color: "var(--et-text)",
        borderBottom: "1px solid var(--et-border)",
        verticalAlign: "middle",
        ...style,
      }}
    >
      {children}
    </td>
  );
}

export function Pager({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 14, justifyContent: "flex-end" }}>
      <span style={{ fontSize: 12, color: MUTED }}>
        共 {total} 条 · 第 {page}/{pages} 页
      </span>
      <Button small variant="ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        上一页
      </Button>
      <Button small variant="ghost" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        下一页
      </Button>
    </div>
  );
}

export function PageTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 22, gap: 16, flexWrap: "wrap" }}>
      <div>
        <h1 style={{ fontSize: 24, fontWeight: 800, color: "var(--et-text)", margin: 0 }}>{title}</h1>
        {subtitle && <p style={{ fontSize: 13, color: MUTED, margin: "6px 0 0" }}>{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

// ── 加载骨架（表格占位）──────────────────────────────────────────────────────
export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div style={{ border: BORDER, borderRadius: 14, overflow: "hidden" }}>
      <div style={{ display: "flex", gap: 0, background: PANEL, padding: "12px 14px", borderBottom: BORDER }}>
        {Array.from({ length: cols }).map((_, i) => (
          <div key={i} style={{ flex: 1, height: 11, margin: "0 8px", borderRadius: 4, background: "var(--et-surface-3)" }} />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} style={{ display: "flex", padding: "13px 14px", borderBottom: "1px solid var(--et-border)" }}>
          {Array.from({ length: cols }).map((_, c) => (
            <div key={c}
              style={{
                flex: 1, height: 12, margin: "0 8px", borderRadius: 4,
                width: `${60 + ((r + c) % 4) * 10}%`,
                background: "linear-gradient(100deg, rgba(var(--et-ink-rgb),0.04) 30%, rgba(var(--et-ink-rgb),0.10) 50%, rgba(var(--et-ink-rgb),0.04) 70%)",
                backgroundSize: "200% 100%",
                animation: `adminShimmer 1.4s ease-in-out ${(r % 3) * 0.15}s infinite`,
              }} />
          ))}
        </div>
      ))}
      <style>{`@keyframes adminShimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}`}</style>
    </div>
  );
}

// ── 空态 ─────────────────────────────────────────────────────────────────────
export function EmptyState({ icon = "∅", title, hint }: { icon?: string; title: string; hint?: string }) {
  return (
    <div style={{ padding: "44px 20px", textAlign: "center" }}>
      <div style={{ fontSize: 30, color: MUTED_2, marginBottom: 10 }}>{icon}</div>
      <div style={{ color: "var(--et-text)", fontSize: 14, fontWeight: 600 }}>{title}</div>
      {hint && <div style={{ color: MUTED, fontSize: 12, marginTop: 6 }}>{hint}</div>}
    </div>
  );
}

// ── 错误态（可重试）─────────────────────────────────────────────────────────
export function ErrorState({ message = "数据加载失败", onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div style={{ padding: "36px 20px", textAlign: "center" }}>
      <div style={{ fontSize: 26, marginBottom: 10 }}>⚠️</div>
      <div style={{ color: "#ff6b6b", fontSize: 14, fontWeight: 600 }}>{message}</div>
      {onRetry && (
        <div style={{ marginTop: 14 }}>
          <Button small variant="ghost" onClick={onRetry}>重试</Button>
        </div>
      )}
    </div>
  );
}

// ── 防抖 hook（搜索输入）─────────────────────────────────────────────────────
export function useDebounced<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

// ── 数字千分位 ───────────────────────────────────────────────────────────────
export function fmtNum(n: number | null | undefined): string {
  return Number(n ?? 0).toLocaleString("zh-CN");
}

// 简易 toast：成功/失败短提示。
export function Toast({ msg, kind }: { msg: string; kind: "ok" | "bad" }) {
  if (!msg) return null;
  return (
    <div
      style={{
        position: "fixed",
        bottom: 28,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 2000,
        padding: "12px 22px",
        borderRadius: 12,
        background: kind === "ok" ? "var(--et-accent)" : "rgba(255,77,79,0.95)",
        color: "#fff",
        fontSize: 14,
        fontWeight: 600,
        boxShadow: "0 12px 40px rgba(0,0,0,0.5)",
        fontFamily: FONT,
      }}
    >
      {msg}
    </div>
  );
}
