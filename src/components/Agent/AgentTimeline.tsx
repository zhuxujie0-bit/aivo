"use client";

// 「智能体步骤」 (Agent Mode) timeline panel — design spec §3.4.
//
// A right-side panel listing the loop's steps top-to-bottom. Pure renderer: the
// page owns the SSE connection + state and passes it down. The panel surfaces:
//   · a live 算力 meter (spent / budget) in the header,
//   · a prominent 停止 button (calls onStop → POST /api/agent/run/stop, §4.3),
//   · the plan banner with an optional 预计消耗 N 算力 + 继续/取消 gate (§4 estimate gate),
//   · per-step rows: icon · title · status · 算力 cost chip · sub-progress.
//
// BRAND LOCK: uses ONLY the themed tokens from uiPrefs (bg #0d0d1a / sidebar
// #111118 / card #1a1a2e / accent var(--et-accent), font Noto Sans SC). No new colors/fonts.

import { useI18n, useTheme } from "@/components/uiPrefs";

const FONT = "'Noto Sans SC', 'PingFang SC', sans-serif";

export type UIStepStatus = "planned" | "running" | "done" | "failed" | "skipped" | "retrying";

export interface UIStep {
  id: string;
  index: number;
  tool: string;
  title: string;
  status: UIStepStatus;
  cost: number;
  elapsed?: number; // live per-second tick (generate_image)
  note?: string; // current sub-progress label
  sectionsDone?: number; // detail-page progress
  totalSections?: number;
  assetCount?: number; // how many assets this step has dropped on the canvas
}

export type UIRunStatus = "idle" | "planning" | "running" | "paused" | "stopped" | "done" | "failed";

export interface AgentTimelineProps {
  open: boolean;
  status: UIRunStatus;
  goal: string;
  plan: string[];
  steps: UIStep[];
  spentCredits: number;
  maxCredits: number;
  estimatedCredits: number;
  balance: number;
  needsConfirm: boolean; // plan estimate > balance → show 继续/取消 gate
  errorText?: string;
  onStop: () => void;
  onConfirm: () => void;
  onCancel: () => void;
  onClose: () => void;
}

// Per-tool glyph (inline SVG, currentColor). Keeps the row scannable.
function ToolIcon({ tool, color }: { tool: string; color: string }) {
  const common = { width: 14, height: 14, fill: "none", stroke: color, strokeWidth: 1.8, viewBox: "0 0 24 24" } as const;
  if (tool === "expand_prompt") {
    return (
      <svg {...common}>
        <path d="M4 7h16M4 12h10M4 17h7" strokeLinecap="round" />
      </svg>
    );
  }
  if (tool === "generate_detail_page") {
    return (
      <svg {...common}>
        <rect x="5" y="3" width="14" height="18" rx="2" />
        <path d="M9 7h6M9 11h6M9 15h4" strokeLinecap="round" />
      </svg>
    );
  }
  if (tool === "generate_video") {
    return (
      <svg {...common}>
        <polygon points="23 7 16 12 23 17 23 7" />
        <rect x="1" y="5" width="15" height="14" rx="2" />
      </svg>
    );
  }
  if (tool === "generate_image") {
    return (
      <svg {...common}>
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <circle cx="8.5" cy="8.5" r="1.5" />
        <path d="M21 15l-5-5L5 21" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3" strokeLinecap="round" />
    </svg>
  );
}

export default function AgentTimeline(props: AgentTimelineProps) {
  const { t } = useI18n();
  const { tokens } = useTheme();
  if (!props.open) return null;

  const accent = tokens.accent; // var(--et-accent) — brand primary
  const isLive = props.status === "planning" || props.status === "running" || props.status === "paused";
  const pct = props.maxCredits > 0 ? Math.min(100, (props.spentCredits / props.maxCredits) * 100) : 0;

  const statusLabel: Record<UIRunStatus, string> = {
    idle: t("待机", "Idle"),
    planning: t("规划中", "Planning"),
    running: t("执行中", "Running"),
    paused: t("已暂停", "Paused"),
    stopped: t("已停止", "Stopped"),
    done: t("已完成", "Done"),
    failed: t("失败", "Failed"),
  };

  return (
    <div
      style={{
        position: "absolute",
        top: 44,
        right: 0,
        width: 360,
        maxHeight: "calc(100vh - 120px)",
        display: "flex",
        flexDirection: "column",
        background: tokens.card,
        borderRadius: 12,
        border: `1px solid ${tokens.borderAlpha(0.1)}`,
        boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
        zIndex: 200,
        overflow: "hidden",
        fontFamily: FONT,
      }}
    >
      {/* ── Header: title + status + close ── */}
      <div style={{ padding: "14px 16px 10px", borderBottom: `1px solid ${tokens.borderAlpha(0.06)}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <span style={{ display: "inline-flex", color: accent }}>
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span style={{ fontWeight: 700, fontSize: 14, color: tokens.text }}>{t("智能体步骤", "Agent Steps")}</span>
            <span
              style={{
                fontSize: 10,
                color: isLive ? accent : tokens.textAlpha(0.4),
                background: isLive ? "rgba(var(--et-accent-rgb),0.14)" : tokens.borderAlpha(0.06),
                border: `1px solid ${isLive ? "rgba(var(--et-accent-rgb),0.35)" : "transparent"}`,
                padding: "1px 7px",
                borderRadius: 999,
              }}
            >
              {statusLabel[props.status]}
            </span>
          </div>
          <button
            onClick={props.onClose}
            aria-label={t("关闭", "Close")}
            style={{ background: "none", border: "none", color: tokens.textAlpha(0.5), cursor: "pointer", fontSize: 18, lineHeight: 1 }}
          >
            ×
          </button>
        </div>
        {props.goal && (
          <div
            style={{
              marginTop: 6,
              fontSize: 11,
              color: tokens.textAlpha(0.55),
              overflow: "hidden",
              textOverflow: "ellipsis",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
            }}
          >
            {props.goal}
          </div>
        )}
      </div>

      {/* ── 算力 meter + 停止 ── */}
      <div style={{ padding: "10px 16px", borderBottom: `1px solid ${tokens.borderAlpha(0.06)}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <span style={{ fontSize: 11, color: tokens.textAlpha(0.5) }}>
            {t("已消耗算力", "Credits spent")}{" "}
            <span style={{ color: tokens.text, fontWeight: 700 }}>{props.spentCredits}</span>
            <span style={{ color: tokens.textAlpha(0.35) }}> / {props.maxCredits || "—"}</span>
          </span>
          {isLive && (
            <button
              onClick={props.onStop}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 5,
                height: 26,
                padding: "0 12px",
                background: "rgba(255,107,107,0.12)",
                border: `1px solid ${tokens.danger}`,
                borderRadius: 999,
                color: tokens.danger,
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
                fontFamily: FONT,
              }}
            >
              <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
              {t("停止", "Stop")}
            </button>
          )}
        </div>
        <div style={{ height: 5, background: tokens.borderAlpha(0.08), borderRadius: 999, overflow: "hidden" }}>
          <div
            style={{
              width: `${pct}%`,
              height: "100%",
              background: `linear-gradient(90deg, ${accent}, ${accent})`,
              borderRadius: 999,
              transition: "width 0.3s ease",
            }}
          />
        </div>
      </div>

      {/* ── Plan banner (+ 继续/取消 gate when estimate > balance) ── */}
      {props.plan.length > 0 && (
        <div style={{ padding: "10px 16px", borderBottom: `1px solid ${tokens.borderAlpha(0.06)}` }}>
          <div style={{ fontSize: 11, color: tokens.textAlpha(0.45), marginBottom: 5 }}>
            {t("执行计划", "Plan")}
            {props.estimatedCredits > 0 && (
              <span style={{ color: accent, fontWeight: 700 }}>
                {" · "}
                {t(`预计消耗 ${props.estimatedCredits} 算力`, `Est. ${props.estimatedCredits} credits`)}
              </span>
            )}
          </div>
          <ol style={{ margin: 0, paddingLeft: 16, display: "flex", flexDirection: "column", gap: 2 }}>
            {props.plan.map((p, i) => (
              <li key={i} style={{ fontSize: 11.5, color: tokens.textAlpha(0.6), lineHeight: 1.4 }}>
                {p}
              </li>
            ))}
          </ol>

          {props.needsConfirm && (
            <div
              style={{
                marginTop: 10,
                padding: "9px 11px",
                background: "rgba(var(--et-accent-rgb),0.08)",
                border: `1px solid rgba(var(--et-accent-rgb),0.3)`,
                borderRadius: 9,
              }}
            >
              <div style={{ fontSize: 11.5, color: tokens.textAlpha(0.7), marginBottom: 8, lineHeight: 1.45 }}>
                {t(
                  `预计消耗 ${props.estimatedCredits} 算力，超过当前余额 ${props.balance}。是否继续？`,
                  `This plan may cost ${props.estimatedCredits} credits, above your balance of ${props.balance}. Continue?`,
                )}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  onClick={props.onConfirm}
                  style={{
                    flex: 1,
                    height: 30,
                    background: `linear-gradient(135deg, ${accent}, var(--et-accent-soft))`,
                    border: "none",
                    borderRadius: 8,
                    color: "#fff",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    fontFamily: FONT,
                  }}
                >
                  {t("继续", "Continue")}
                </button>
                <button
                  onClick={props.onCancel}
                  style={{
                    flex: 1,
                    height: 30,
                    background: "transparent",
                    border: `1px solid ${tokens.borderAlpha(0.18)}`,
                    borderRadius: 8,
                    color: tokens.textAlpha(0.6),
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                    fontFamily: FONT,
                  }}
                >
                  {t("取消", "Cancel")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Step rows ── */}
      <div style={{ padding: "8px 12px", overflowY: "auto", flex: 1 }}>
        {props.status === "planning" && props.steps.length === 0 && (
          <div style={{ padding: "16px 8px", display: "flex", alignItems: "center", gap: 9 }}>
            <span
              style={{
                width: 13,
                height: 13,
                border: `2px solid ${tokens.borderAlpha(0.2)}`,
                borderTopColor: accent,
                borderRadius: "50%",
                animation: "spin 0.7s linear infinite",
                display: "inline-block",
              }}
            />
            <span style={{ fontSize: 12, color: tokens.textAlpha(0.5) }}>{t("正在规划…", "Planning…")}</span>
          </div>
        )}

        {props.steps.map((s) => (
          <StepRow key={s.id} step={s} accent={accent} tokens={tokens} t={t} />
        ))}

        {props.errorText && (
          <div
            style={{
              margin: "8px 4px 4px",
              padding: "9px 11px",
              background: "rgba(255,107,107,0.08)",
              border: `1px solid rgba(255,107,107,0.28)`,
              borderRadius: 9,
              fontSize: 11.5,
              color: tokens.danger,
              lineHeight: 1.45,
            }}
          >
            {props.errorText}
          </div>
        )}
      </div>

      {/* ── Footer summary on terminal states ── */}
      {(props.status === "done" || props.status === "stopped") && (
        <div
          style={{
            padding: "10px 16px",
            borderTop: `1px solid ${tokens.borderAlpha(0.06)}`,
            fontSize: 11.5,
            color: tokens.textAlpha(0.55),
            display: "flex",
            justifyContent: "space-between",
          }}
        >
          <span>
            {props.status === "done" ? t("运行完成", "Run complete") : t("已停止", "Stopped")} ·{" "}
            {props.steps.filter((s) => s.status === "done").length}/{props.steps.length}
          </span>
          <span style={{ color: accent, fontWeight: 700 }}>
            {t(`共 ${props.spentCredits} 算力`, `${props.spentCredits} credits`)}
          </span>
        </div>
      )}
    </div>
  );
}

function StepRow({
  step,
  accent,
  tokens,
  t,
}: {
  step: UIStep;
  accent: string;
  tokens: ReturnType<typeof useTheme>["tokens"];
  t: (zh: string, en: string) => string;
}) {
  const isRunning = step.status === "running" || step.status === "retrying";
  const isDone = step.status === "done";
  const isFailed = step.status === "failed";
  const isSkipped = step.status === "skipped";

  const statusColor = isDone
    ? tokens.textAlpha(0.5)
    : isFailed || isSkipped
      ? tokens.danger
      : isRunning
        ? accent
        : tokens.textAlpha(0.4);

  const subProgress =
    step.totalSections && step.totalSections > 0
      ? `${step.sectionsDone ?? 0}/${step.totalSections} ${t("张完成", "done")}`
      : step.note
        ? step.note
        : typeof step.elapsed === "number" && step.elapsed > 0
          ? `${step.elapsed}s`
          : "";

  return (
    <div
      style={{
        display: "flex",
        gap: 10,
        padding: "9px 8px",
        borderRadius: 9,
        background: isRunning ? "rgba(var(--et-accent-rgb),0.06)" : "transparent",
        border: `1px solid ${isRunning ? "rgba(var(--et-accent-rgb),0.18)" : "transparent"}`,
        marginBottom: 3,
        opacity: isSkipped ? 0.55 : 1,
      }}
    >
      {/* Status dot / icon */}
      <div style={{ paddingTop: 1, flexShrink: 0 }}>
        {isRunning ? (
          <span
            style={{
              width: 14,
              height: 14,
              border: `2px solid ${tokens.borderAlpha(0.2)}`,
              borderTopColor: accent,
              borderRadius: "50%",
              animation: "spin 0.7s linear infinite",
              display: "inline-block",
            }}
          />
        ) : isDone ? (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={statusColor} strokeWidth="2.4">
            <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : isFailed || isSkipped ? (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={statusColor} strokeWidth="2.2">
            <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
          </svg>
        ) : (
          <span style={{ display: "inline-flex", color: tokens.textAlpha(0.35) }}>
            <ToolIcon tool={step.tool} color={tokens.textAlpha(0.35)} />
          </span>
        )}
      </div>

      {/* Title + sub-progress */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ display: "inline-flex", color: isRunning ? accent : tokens.textAlpha(0.45), flexShrink: 0 }}>
            <ToolIcon tool={step.tool} color={isRunning ? accent : tokens.textAlpha(0.45)} />
          </span>
          <span
            style={{
              fontSize: 12.5,
              color: isFailed || isSkipped ? tokens.textAlpha(0.5) : tokens.text,
              fontWeight: isRunning ? 600 : 500,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {step.title}
          </span>
        </div>
        {subProgress && (
          <div style={{ fontSize: 10.5, color: tokens.textAlpha(0.4), marginTop: 3 }}>{subProgress}</div>
        )}
        {step.status === "retrying" && (
          <div style={{ fontSize: 10.5, color: accent, marginTop: 3 }}>{t("未达标，正在重试", "Retrying…")}</div>
        )}
      </div>

      {/* Cost chip */}
      {step.cost > 0 && (
        <div style={{ flexShrink: 0, alignSelf: "flex-start" }}>
          <span
            style={{
              fontSize: 10,
              color: tokens.textAlpha(0.5),
              background: tokens.borderAlpha(0.07),
              padding: "1px 6px",
              borderRadius: 999,
              whiteSpace: "nowrap",
            }}
          >
            {step.cost} {t("算力", "cr")}
          </span>
        </div>
      )}
    </div>
  );
}
