"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { FooterTemplateItem } from "@/lib/site-content";

// 官网页脚「模板」列 —— 渲染后台可配置的页脚条目，并按 openMode × source 处理点击。
//
// 行为矩阵（与规格一致）：
//   link    + newtab → <a target=_blank>
//   link    + page   → 同窗导航到 url（站内 /… 用 <Link>，否则 <a>）
//   link    + modal  → modal 内 <iframe src=url>
//   richtext+ newtab → 新标签打开 /official/page/<slug>
//   richtext+ page   → 同窗导航到 /official/page/<slug>
//   richtext+ modal  → modal 内渲染清洗后的 html
//
// 服务端已对每条 richtext 预先清洗出 sanitizedHtml（避免把清洗逻辑打进客户端 bundle）。

export interface FooterTemplateRenderItem extends FooterTemplateItem {
  /** 服务端清洗后的安全 HTML（仅 richtext 用；modal 直接 dangerouslySetInnerHTML）。 */
  sanitizedHtml: string;
}

type ModalState =
  | { kind: "iframe"; title: string; url: string }
  | { kind: "html"; title: string; html: string }
  | null;

export function FooterTemplates({
  title,
  items,
}: {
  title: string;
  items: FooterTemplateRenderItem[];
}) {
  const [modal, setModal] = useState<ModalState>(null);

  const close = useCallback(() => setModal(null), []);

  // Esc 关闭 modal。
  useEffect(() => {
    if (!modal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal, close]);

  if (!items || items.length === 0) return null;

  return (
    <div>
      <p className="footer-col-title">{title}</p>
      <ul className="footer-links">
        {items.map((it, i) => (
          <li key={i}>
            <FooterTemplateLink item={it} onModal={setModal} />
          </li>
        ))}
      </ul>

      {modal && <FooterModal state={modal} onClose={close} />}
    </div>
  );
}

function FooterTemplateLink({
  item,
  onModal,
}: {
  item: FooterTemplateRenderItem;
  onModal: (s: ModalState) => void;
}) {
  const { label, openMode, source, url, slug, sanitizedHtml } = item;
  const pageHref = `/official/page/${slug}`;

  // ── source === "link" ──
  if (source === "link") {
    if (openMode === "newtab") {
      return (
        <a href={url || "#"} target="_blank" rel="noopener noreferrer">
          {label}
        </a>
      );
    }
    if (openMode === "modal") {
      return (
        <a
          role="button"
          tabIndex={0}
          style={{ cursor: "pointer" }}
          onClick={() => onModal({ kind: "iframe", title: label, url })}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onModal({ kind: "iframe", title: label, url });
            }
          }}
        >
          {label}
        </a>
      );
    }
    // openMode === "page": 同窗导航到 url（站内 /… 用 <Link>，否则 <a> 无 target）。
    if (url.startsWith("/")) {
      return <Link href={url}>{label}</Link>;
    }
    return <a href={url || "#"}>{label}</a>;
  }

  // ── source === "richtext" ──
  if (openMode === "newtab") {
    return (
      <a href={pageHref} target="_blank" rel="noopener noreferrer">
        {label}
      </a>
    );
  }
  if (openMode === "modal") {
    return (
      <a
        role="button"
        tabIndex={0}
        style={{ cursor: "pointer" }}
        onClick={() => onModal({ kind: "html", title: label, html: sanitizedHtml })}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onModal({ kind: "html", title: label, html: sanitizedHtml });
          }
        }}
      >
        {label}
      </a>
    );
  }
  // openMode === "page": 同窗导航到 /official/page/<slug>。
  return <Link href={pageHref}>{label}</Link>;
}

// 品牌锁配色的居中弹窗：固定遮罩 + 居中面板。点遮罩 / ✕ / Esc 关闭。
function FooterModal({ state, onClose }: { state: NonNullable<ModalState>; onClose: () => void }) {
  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 4000,
        background: "rgba(5, 8, 22, 0.78)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "relative",
          width: "min(720px, 100%)",
          maxHeight: "85vh",
          display: "flex",
          flexDirection: "column",
          background: "#0e1530",
          border: "1px solid var(--border)",
          borderRadius: 16,
          boxShadow: "0 24px 80px rgba(0,0,0,0.6)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "16px 20px",
            borderBottom: "1px solid var(--border)",
          }}
        >
          <span style={{ fontSize: 15, fontWeight: 700, color: "var(--text)" }}>{state.title}</span>
          <button
            onClick={onClose}
            aria-label="关闭"
            style={{
              background: "none",
              border: "none",
              color: "var(--text-muted)",
              fontSize: 20,
              lineHeight: 1,
              cursor: "pointer",
              padding: 4,
            }}
          >
            ✕
          </button>
        </div>

        {state.kind === "iframe" ? (
          <iframe
            src={state.url}
            title={state.title}
            style={{ width: "100%", height: "70vh", border: "none", background: "#fff" }}
          />
        ) : (
          <div
            className="footer-modal-richtext"
            style={{ padding: "20px 24px", overflowY: "auto", color: "var(--text)", lineHeight: 1.75 }}
            dangerouslySetInnerHTML={{ __html: state.html }}
          />
        )}
      </div>
    </div>
  );
}
