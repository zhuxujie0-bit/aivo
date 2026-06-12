"use client";

import { useState } from "react";
import { LogoMark } from "@/components/Logo";
import { useI18n, useTheme } from "@/components/uiPrefs";

interface QueuePanelProps {
  onClose: () => void;
}

export default function QueuePanel({ onClose }: QueuePanelProps) {
  const [tab, setTab] = useState<"active" | "done">("active");
  const { t } = useI18n();
  const { tokens } = useTheme();

  return (
    <div
      style={{
        position: "absolute",
        top: 44,
        right: 0,
        width: 350,
        background: tokens.card,
        borderRadius: 12,
        border: `1px solid ${tokens.borderAlpha(0.1)}`,
        boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
        zIndex: 200,
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <div style={{ padding: "16px 16px 12px", borderBottom: `1px solid ${tokens.borderAlpha(0.06)}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
          <span style={{ fontWeight: "700", fontSize: 15, color: tokens.text }}>{t("队列任务", "Queue")}</span>
          <button
            onClick={onClose}
            style={{ background: "none", border: "none", color: tokens.textAlpha(0.5), cursor: "pointer", fontSize: 16 }}
          >
            ×
          </button>
        </div>
        <span style={{ fontSize: 12, color: tokens.textAlpha(0.4) }}>{t("查看生成任务状态（最近10条）", "View generation task status (last 10)")}</span>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", padding: "8px 16px", gap: 8, borderBottom: `1px solid ${tokens.borderAlpha(0.06)}` }}>
        <button
          onClick={() => setTab("active")}
          style={{
            padding: "5px 14px",
            borderRadius: 999,
            border: "none",
            background: tab === "active" ? tokens.border : "transparent",
            color: tab === "active" ? tokens.text : tokens.textAlpha(0.5),
            cursor: "pointer",
            fontSize: 13,
          }}
        >
          {t("进行中 (0)", "Active (0)")}
        </button>
        <button
          onClick={() => setTab("done")}
          style={{
            padding: "5px 14px",
            borderRadius: 999,
            border: "none",
            background: tab === "done" ? tokens.border : "transparent",
            color: tab === "done" ? tokens.text : tokens.textAlpha(0.5),
            cursor: "pointer",
            fontSize: 13,
          }}
        >
          {t("已完成 (0)", "Done (0)")}
        </button>
      </div>

      {/* Info */}
      <div style={{ padding: "10px 16px", borderBottom: `1px solid ${tokens.borderAlpha(0.06)}` }}>
        <span style={{ fontSize: 12, color: tokens.textAlpha(0.4) }}>{t("个人并发：1 / 已使用：0", "Concurrency: 1 / In use: 0")}</span>
      </div>

      {/* Expandable rows */}
      <div style={{ padding: "8px 16px" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "8px 0",
            color: tokens.textAlpha(0.5),
            fontSize: 13,
            borderBottom: `1px solid ${tokens.borderAlpha(0.04)}`,
          }}
        >
          <span>{t("处理中 (0)", "Processing (0)")}</span>
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "8px 0",
            color: tokens.textAlpha(0.5),
            fontSize: 13,
          }}
        >
          <span>{t("排队中 (0)", "Queued (0)")}</span>
        </div>
      </div>

      {/* Empty state */}
      <div style={{ padding: "24px 16px", textAlign: "center" }}>
        <div style={{ marginBottom: 8, opacity: 0.4, display: "inline-block" }}>
          <LogoMark size={36} />
        </div>
        <div style={{ fontSize: 12, color: tokens.textAlpha(0.3) }}>{t("暂无处理中的任务", "No active tasks")}</div>
      </div>
    </div>
  );
}
