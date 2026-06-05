"use client";

import { useState } from "react";
import { LogoMark } from "@/components/Logo";

interface QueuePanelProps {
  onClose: () => void;
}

export default function QueuePanel({ onClose }: QueuePanelProps) {
  const [tab, setTab] = useState<"active" | "done">("active");

  return (
    <div
      style={{
        position: "absolute",
        top: 44,
        right: 0,
        width: 350,
        background: "#1a1a2e",
        borderRadius: 12,
        border: "1px solid rgba(255,255,255,0.1)",
        boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
        zIndex: 200,
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <div style={{ padding: "16px 16px 12px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
          <span style={{ fontWeight: "700", fontSize: 15, color: "#fff" }}>队列任务</span>
          <button
            onClick={onClose}
            style={{ background: "none", border: "none", color: "rgba(255,255,255,0.5)", cursor: "pointer", fontSize: 16 }}
          >
            ×
          </button>
        </div>
        <span style={{ fontSize: 12, color: "rgba(255,255,255,0.4)" }}>查看生成任务状态（最近10条）</span>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", padding: "8px 16px", gap: 8, borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <button
          onClick={() => setTab("active")}
          style={{
            padding: "5px 14px",
            borderRadius: 999,
            border: "none",
            background: tab === "active" ? "#2a2a4a" : "transparent",
            color: tab === "active" ? "#fff" : "rgba(255,255,255,0.5)",
            cursor: "pointer",
            fontSize: 13,
          }}
        >
          进行中 (0)
        </button>
        <button
          onClick={() => setTab("done")}
          style={{
            padding: "5px 14px",
            borderRadius: 999,
            border: "none",
            background: tab === "done" ? "#2a2a4a" : "transparent",
            color: tab === "done" ? "#fff" : "rgba(255,255,255,0.5)",
            cursor: "pointer",
            fontSize: 13,
          }}
        >
          已完成 (0)
        </button>
      </div>

      {/* Info */}
      <div style={{ padding: "10px 16px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <span style={{ fontSize: 12, color: "rgba(255,255,255,0.4)" }}>个人并发：1 / 已使用：0</span>
      </div>

      {/* Expandable rows */}
      <div style={{ padding: "8px 16px" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "8px 0",
            color: "rgba(255,255,255,0.5)",
            fontSize: 13,
            borderBottom: "1px solid rgba(255,255,255,0.04)",
          }}
        >
          <span>处理中 (0)</span>
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "8px 0",
            color: "rgba(255,255,255,0.5)",
            fontSize: 13,
          }}
        >
          <span>排队中 (0)</span>
        </div>
      </div>

      {/* Empty state */}
      <div style={{ padding: "24px 16px", textAlign: "center" }}>
        <div style={{ marginBottom: 8, opacity: 0.4, display: "inline-block" }}>
          <LogoMark size={36} />
        </div>
        <div style={{ fontSize: 12, color: "rgba(255,255,255,0.3)" }}>暂无处理中的任务</div>
      </div>
    </div>
  );
}
