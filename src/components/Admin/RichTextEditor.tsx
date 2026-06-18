"use client";

import React, { useEffect, useRef } from "react";
import { Button, MUTED, BORDER, BG, FONT } from "@/components/Admin/ui";

// 轻量富文本编辑器（后台「页脚模板」专用）。一个 contentEditable + 极简工具栏。
// 通过 onChange(html) 回传 HTML，由 props.value 初始填充。
//
// 实现说明：使用 document.execCommand —— 已弃用但对内部后台工具足够，且零依赖。
// 输出的 HTML 在公开渲染前会经 @/lib/sanitize-html 清洗，故此处不追求纯净输出。

type Cmd =
  | { kind: "exec"; cmd: string; arg?: string; label: string; title: string }
  | { kind: "format"; block: string; label: string; title: string }
  | { kind: "link"; label: string; title: string };

const TOOLS: Cmd[] = [
  { kind: "exec", cmd: "bold", label: "B", title: "粗体" },
  { kind: "exec", cmd: "italic", label: "I", title: "斜体" },
  { kind: "format", block: "h3", label: "H3", title: "标题" },
  { kind: "format", block: "p", label: "¶", title: "段落" },
  { kind: "exec", cmd: "insertUnorderedList", label: "• 列表", title: "无序列表" },
  { kind: "link", label: "🔗 链接", title: "插入链接" },
];

export function RichTextEditor({
  value,
  onChange,
}: {
  value: string;
  onChange: (html: string) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  // 仅在外部 value 与当前 DOM 不一致时回填（避免每次按键重置光标）。
  useEffect(() => {
    const el = ref.current;
    if (el && el.innerHTML !== value) el.innerHTML = value || "";
  }, [value]);

  const emit = () => {
    if (ref.current) onChange(ref.current.innerHTML);
  };

  const run = (cmd: Cmd) => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    if (cmd.kind === "exec") {
      document.execCommand(cmd.cmd, false, cmd.arg);
    } else if (cmd.kind === "format") {
      document.execCommand("formatBlock", false, cmd.block);
    } else if (cmd.kind === "link") {
      const url = window.prompt("链接地址（http(s):// 或 /站内路径）", "https://");
      if (url) document.execCommand("createLink", false, url);
    }
    emit();
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <span style={{ fontSize: 12, color: MUTED, fontWeight: 600 }}>富文本内容</span>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {TOOLS.map((t, i) => (
          <Button key={i} small variant="ghost" onClick={() => run(t)}>
            <span title={t.title} style={{ fontStyle: t.kind === "exec" && t.cmd === "italic" ? "italic" : undefined, fontWeight: t.kind === "exec" && t.cmd === "bold" ? 800 : 600 }}>
              {t.label}
            </span>
          </Button>
        ))}
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        onInput={emit}
        onBlur={emit}
        style={{
          minHeight: 140,
          padding: "12px 14px",
          borderRadius: 9,
          background: BG,
          border: BORDER,
          color: "#fff",
          fontSize: 13,
          fontFamily: FONT,
          lineHeight: 1.7,
          outline: "none",
          overflowY: "auto",
        }}
      />
      <span style={{ fontSize: 11, color: MUTED, opacity: 0.7 }}>
        支持 粗体 / 斜体 / 标题 / 列表 / 链接。内容会在官网渲染前自动清洗，仅保留安全标签。
      </span>
    </div>
  );
}
