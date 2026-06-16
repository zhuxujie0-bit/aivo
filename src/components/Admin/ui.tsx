"use client";

import React from "react";

// ── Brand lock ──
export const BG = "#0d0d1a";
export const PANEL = "#111118";
export const CARD = "#1a1a2e";
export const PURPLE = "#6B4EFF";
export const PURPLE_LITE = "#9B6BFF";
export const FONT = "'Noto Sans SC', 'PingFang SC', sans-serif";
export const BORDER = "1px solid rgba(255,255,255,0.08)";
export const MUTED = "rgba(255,255,255,0.5)";
export const MUTED_2 = "rgba(255,255,255,0.35)";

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
      <span style={{ fontSize: 28, fontWeight: 800, color: accent ? PURPLE_LITE : "#fff", lineHeight: 1.1 }}>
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
      ? "linear-gradient(135deg,#6B4EFF,#9B6BFF)"
      : variant === "danger"
      ? "rgba(255,77,79,0.12)"
      : "transparent";
  const color = variant === "danger" ? "#ff6b6b" : "#fff";
  const border =
    variant === "ghost"
      ? "1px solid rgba(255,255,255,0.16)"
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
        background: BG,
        border: BORDER,
        color: "#fff",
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
    ok: { bg: "rgba(107,78,255,0.16)", color: PURPLE_LITE },
    warn: { bg: "rgba(255,176,32,0.14)", color: "#ffb020" },
    bad: { bg: "rgba(255,77,79,0.14)", color: "#ff6b6b" },
    muted: { bg: "rgba(255,255,255,0.06)", color: MUTED },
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
        color: "rgba(255,255,255,0.85)",
        borderBottom: "1px solid rgba(255,255,255,0.05)",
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
        <h1 style={{ fontSize: 24, fontWeight: 800, color: "#fff", margin: 0 }}>{title}</h1>
        {subtitle && <p style={{ fontSize: 13, color: MUTED, margin: "6px 0 0" }}>{subtitle}</p>}
      </div>
      {right}
    </div>
  );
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
        background: kind === "ok" ? "rgba(107,78,255,0.95)" : "rgba(255,77,79,0.95)",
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
