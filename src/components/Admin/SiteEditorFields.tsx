"use client";

import React from "react";
import { Button, MUTED, BORDER, PANEL, BG, FONT, PURPLE_LITE } from "@/components/Admin/ui";

// 「官网内容」编辑器的通用表单原语：文本框 / 多行 / 字段组 / 数组编辑器（增删 + 上下移）。
// 全部沿用 App 后台品牌锁外观（深色卡、紫色主色、Noto Sans SC）。

export function Field({
  label,
  value,
  onChange,
  placeholder,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  hint?: string;
}) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ fontSize: 12, color: MUTED, fontWeight: 600 }}>{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        style={{
          padding: "9px 12px",
          borderRadius: 9,
          background: "var(--et-surface-3)",
          border: BORDER,
          color: "var(--et-text)",
          fontSize: 13,
          fontFamily: FONT,
          outline: "none",
        }}
      />
      {hint && <span style={{ fontSize: 11, color: MUTED, opacity: 0.7 }}>{hint}</span>}
    </label>
  );
}

export function TextArea({
  label,
  value,
  onChange,
  placeholder,
  rows = 3,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  rows?: number;
  hint?: string;
}) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ fontSize: 12, color: MUTED, fontWeight: 600 }}>{label}</span>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={rows}
        style={{
          padding: "9px 12px",
          borderRadius: 9,
          background: "var(--et-surface-3)",
          border: BORDER,
          color: "var(--et-text)",
          fontSize: 13,
          fontFamily: FONT,
          outline: "none",
          resize: "vertical",
          lineHeight: 1.6,
        }}
      />
      {hint && <span style={{ fontSize: 11, color: MUTED, opacity: 0.7 }}>{hint}</span>}
    </label>
  );
}

// 两列 / 自适应字段网格。
export function FieldGrid({ children, cols = 2 }: { children: React.ReactNode; cols?: number }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))`, gap: 14 }}>
      {children}
    </div>
  );
}

// 折叠分组：每个 section 一块。
export function Section({
  title,
  desc,
  children,
}: {
  title: string;
  desc?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        background: "var(--et-surface)",
        border: BORDER,
        borderRadius: 16,
        padding: 20,
        marginBottom: 18,
      }}
    >
      <div style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: 16, fontWeight: 800, color: "var(--et-text)", margin: 0 }}>{title}</h2>
        {desc && <p style={{ fontSize: 12, color: MUTED, margin: "5px 0 0" }}>{desc}</p>}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>{children}</div>
    </div>
  );
}

// 数组编辑器：渲染每个条目卡，提供 上移 / 下移 / 删除，以及底部「新增」。
// renderItem(item, idx, patch) —— patch(partial) 更新该条目。
export function ArrayEditor<T>({
  items,
  onChange,
  renderItem,
  makeNew,
  addLabel,
  itemLabel,
}: {
  items: T[];
  onChange: (next: T[]) => void;
  renderItem: (item: T, idx: number, patch: (p: Partial<T>) => void) => React.ReactNode;
  makeNew: () => T;
  addLabel: string;
  itemLabel: (idx: number) => string;
}) {
  const patchAt = (idx: number, p: Partial<T>) => {
    const next = items.slice();
    next[idx] = { ...next[idx], ...p };
    onChange(next);
  };
  const removeAt = (idx: number) => onChange(items.filter((_, i) => i !== idx));
  const move = (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= items.length) return;
    const next = items.slice();
    [next[idx], next[j]] = [next[j], next[idx]];
    onChange(next);
  };
  const add = () => onChange([...items, makeNew()]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {items.map((item, idx) => (
        <div
          key={idx}
          style={{
            border: BORDER,
            borderRadius: 12,
            padding: 14,
            background: "var(--et-surface-2)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 12,
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 700, color: PURPLE_LITE }}>{itemLabel(idx)}</span>
            <div style={{ display: "flex", gap: 6 }}>
              <Button small variant="ghost" onClick={() => move(idx, -1)} disabled={idx === 0}>
                ↑
              </Button>
              <Button small variant="ghost" onClick={() => move(idx, 1)} disabled={idx === items.length - 1}>
                ↓
              </Button>
              <Button small variant="danger" onClick={() => removeAt(idx)}>
                删除
              </Button>
            </div>
          </div>
          {renderItem(item, idx, (p) => patchAt(idx, p))}
        </div>
      ))}
      <div>
        <Button small variant="ghost" onClick={add}>
          + {addLabel}
        </Button>
      </div>
      {items.length === 0 && (
        <p style={{ fontSize: 12, color: MUTED, margin: 0, padding: PANEL ? "4px 0" : 0 }}>
          暂无条目，点击上方「新增」添加。
        </p>
      )}
    </div>
  );
}
