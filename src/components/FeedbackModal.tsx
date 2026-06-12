"use client";

import { useEffect, useState } from "react";
import { useI18n, useTheme } from "@/components/uiPrefs";

interface FeedbackModalProps {
  onClose: () => void;
  /** Fires the host's toast (Sidebar toast style). */
  onToast?: (msg: string) => void;
  /** Current pathname, sent with the feedback for context. */
  page?: string;
}

// 反馈 / Feedback — simple popup: textarea + submit + cancel.
// POST /api/feedback { message, page } → { ok: true }  (contract:
// .team/contracts/feedback.md, owned by @api-dev). The fetch is resilient:
// if the route is missing or errors, it cleanly surfaces the error toast
// instead of throwing.
export default function FeedbackModal({ onClose, onToast, page }: FeedbackModalProps) {
  const { t } = useI18n();
  const { tokens, mode } = useTheme();

  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const trimmed = message.trim();
  const canSubmit = trimmed.length > 0 && !submitting;

  async function handleSubmit() {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed, page }),
      });
      let ok = res.ok;
      try {
        const data = await res.json();
        if (data && typeof data.ok === "boolean") ok = res.ok && data.ok;
      } catch {
        // non-JSON response — fall back to the HTTP status
      }
      if (!ok) throw new Error("submit failed");
      onToast?.(t("感谢反馈！", "Thanks for your feedback!"));
      onClose();
    } catch {
      onToast?.(t("提交失败，请稍后再试", "Submission failed, please try again later"));
      setSubmitting(false);
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: tokens.overlay,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        zIndex: 500,
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        style={{
          position: "relative",
          width: "min(460px, 92vw)",
          background: tokens.card,
          borderRadius: 16,
          border: `1px solid ${tokens.borderAlpha(0.1)}`,
          padding: 24,
          display: "flex",
          flexDirection: "column",
          gap: 16,
          boxShadow:
            mode === "light"
              ? "0 12px 40px rgba(26,26,46,0.18)"
              : "0 12px 40px rgba(0,0,0,0.6)",
        }}
      >
        {/* Close */}
        <button
          onClick={onClose}
          aria-label={t("关闭", "Close")}
          style={{
            position: "absolute",
            top: 12,
            right: 14,
            background: "none",
            border: "none",
            color: tokens.textAlpha(0.5),
            cursor: "pointer",
            fontSize: 18,
            lineHeight: 1,
          }}
        >
          ×
        </button>

        {/* Title */}
        <div style={{ paddingRight: 20 }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, color: tokens.text, marginBottom: 4 }}>
            {t("意见反馈", "Feedback")}
          </h2>
          <p style={{ fontSize: 12, color: tokens.textAlpha(0.45) }}>
            {t("您的建议会帮助我们做得更好。", "Your suggestions help us do better.")}
          </p>
        </div>

        {/* Textarea */}
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={t("有什么可以改进的？", "Anything we can improve?")}
          autoFocus
          rows={5}
          style={{
            width: "100%",
            resize: "vertical",
            minHeight: 110,
            background: tokens.inset,
            border: `1px solid ${tokens.borderAlpha(0.1)}`,
            borderRadius: 10,
            padding: "12px 14px",
            fontSize: 14,
            lineHeight: 1.6,
            color: tokens.text,
            fontFamily: "'Noto Sans SC', sans-serif",
            outline: "none",
            boxSizing: "border-box",
          }}
        />

        {/* Actions */}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <button
            onClick={onClose}
            style={{
              borderRadius: 999,
              background: "transparent",
              color: tokens.textAlpha(0.6),
              fontSize: 13,
              padding: "9px 20px",
              border: `1px solid ${tokens.borderAlpha(0.15)}`,
              cursor: "pointer",
              fontFamily: "'Noto Sans SC', sans-serif",
            }}
          >
            {t("取消", "Cancel")}
          </button>
          <button
            onClick={handleSubmit}
            disabled={!canSubmit}
            style={{
              borderRadius: 999,
              background: tokens.accent,
              color: "#fff",
              fontSize: 13,
              fontWeight: 600,
              padding: "9px 24px",
              border: "none",
              cursor: canSubmit ? "pointer" : "not-allowed",
              opacity: canSubmit ? 1 : 0.5,
              fontFamily: "'Noto Sans SC', sans-serif",
            }}
          >
            {submitting ? t("提交中…", "Submitting…") : t("提交", "Submit")}
          </button>
        </div>
      </div>
    </div>
  );
}
