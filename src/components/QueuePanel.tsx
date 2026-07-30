"use client";

import { useEffect, useState } from "react";
import { LogoMark } from "@/components/Logo";
import { useI18n, useTheme } from "@/components/uiPrefs";

interface QueuePanelProps {
  onClose: () => void;
}

// Shape returned by GET /api/queue (kept local so this client component doesn't
// import the server data layer).
interface Job {
  id: string;
  kind: "image" | "video";
  status: "pending" | "done" | "failed";
  prompt_preview: string;
  thumbnail_url: string | null;
  created_at: string;
}

export default function QueuePanel({ onClose }: QueuePanelProps) {
  const [tab, setTab] = useState<"active" | "done">("active");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [active, setActive] = useState(0);
  const [done, setDone] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const { t } = useI18n();
  const { tokens } = useTheme();

  // Poll the live queue while the panel is open. The parent only mounts this
  // component when the panel is shown, so mount/unmount == open/close.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch("/api/queue", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { jobs?: Job[]; active?: number; done?: number };
        if (cancelled) return;
        setJobs(Array.isArray(data.jobs) ? data.jobs : []);
        setActive(data.active ?? 0);
        setDone(data.done ?? 0);
      } catch {
        /* transient — keep last state, try again next tick */
      } finally {
        if (!cancelled) setLoaded(true);
      }
    };
    load();
    const id = setInterval(load, 3000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  const list = jobs.filter((j) => (tab === "active" ? j.status === "pending" : j.status === "done"));

  const kindLabel = (k: Job["kind"]) => (k === "video" ? t("视频", "Video") : t("图片", "Image"));
  const statusText = (s: Job["status"]) =>
    s === "pending" ? t("生成中…", "Generating…") : s === "failed" ? t("失败", "Failed") : t("已完成", "Done");
  const statusColor = (s: Job["status"]) =>
    s === "pending" ? tokens.accentSoft : s === "failed" ? tokens.textAlpha(0.45) : tokens.accent;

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

      {/* Tabs — live counts */}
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
          {t(`进行中 (${active})`, `Active (${active})`)}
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
          {t(`已完成 (${done})`, `Done (${done})`)}
        </button>
      </div>

      {/* Info */}
      <div style={{ padding: "10px 16px", borderBottom: `1px solid ${tokens.borderAlpha(0.06)}` }}>
        <span style={{ fontSize: 12, color: tokens.textAlpha(0.4) }}>
          {t(`处理中：${active} / 已完成：${done}`, `Processing: ${active} / Done: ${done}`)}
        </span>
      </div>

      {/* Live job list (filtered by tab) */}
      {list.length > 0 ? (
        <div style={{ padding: "6px 8px", maxHeight: 300, overflowY: "auto" }}>
          {list.map((j) => (
            <div
              key={j.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "8px 8px",
                borderRadius: 8,
              }}
            >
              {/* thumbnail / placeholder */}
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 7,
                  flexShrink: 0,
                  backgroundColor: tokens.borderAlpha(0.08),
                  backgroundImage: j.thumbnail_url ? `url(${j.thumbnail_url})` : undefined,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {!j.thumbnail_url && (
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 999,
                      background: statusColor(j.status),
                      animation: j.status === "pending" ? "queuePulse 1s ease-in-out infinite" : undefined,
                    }}
                  />
                )}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 13,
                    color: tokens.textAlpha(0.85),
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {j.prompt_preview?.trim() || kindLabel(j.kind)}
                </div>
                <div style={{ fontSize: 11, color: statusColor(j.status), marginTop: 2 }}>
                  {kindLabel(j.kind)} · {statusText(j.status)}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Empty state */
        <div style={{ padding: "24px 16px", textAlign: "center" }}>
          <div style={{ marginBottom: 8, opacity: 0.4, display: "inline-block" }}>
            <LogoMark size={36} />
          </div>
          <div style={{ fontSize: 12, color: tokens.textAlpha(0.3) }}>
            {!loaded
              ? t("加载中…", "Loading…")
              : tab === "active"
                ? t("暂无处理中的任务", "No active tasks")
                : t("暂无已完成的任务", "No completed tasks")}
          </div>
        </div>
      )}

      <style>{`@keyframes queuePulse{0%,100%{opacity:1}50%{opacity:0.3}}`}</style>
    </div>
  );
}
