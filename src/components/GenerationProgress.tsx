"use client";

// GenerationProgress — 口播数字人 step-⑤ 生成等待屏。
//
// Brand-locked, inline-styled. The backend (/api/video-status) returns ONLY
// { status, videoUrl } with status ∈ IN_QUEUE | IN_PROGRESS | COMPLETED |
// FAILED — no progress %, no ETA, no sub-stages. So every sense of progress
// here (stage checklist, elapsed timer, bar fill) is CLIENT-SIMULATED from
// elapsed time off `startedAt`, exactly per .team/design-specs/spokesperson-loading.md.
//
// Animations live as classes in globals.css (`.et-load-*` + keyframes
// etLoadSpin/Breathe/Halo/Check), each with a prefers-reduced-motion fallback —
// inline `animation:` can't be overridden by the reduced-motion media query, so
// the moving pieces are classes and only colors/sizes/layout stay inline.

import { useEffect, useRef, useState } from "react";

// Brand tokens (locked) — mirror the page's C map so colors resolve per-theme.
const C = {
  primary: "var(--et-accent)",
  text: "var(--et-text)",
  sub: "var(--et-text-muted)",
  faint: "var(--et-text-subtle)",
  border: "var(--et-border)",
  ok: "#3ddc97",
};

// Stage advance schedule (seconds), tuned to a ~90s typical render.
const STAGE2_DONE = 18; // 口型对齐 done
const STAGE3_DONE = 62; // 渲染合成 done → 输出成片 active
const NEAR_DONE = 62; // elapsed ≥ → "即将完成" override

const STAGES = ["配音就绪", "口型对齐", "渲染合成", "输出成片"] as const;

const COPY = [
  "正在为口型逐帧对齐，请稍候…",
  "高清渲染中，画面越清晰耗时越久。",
  "数字人表情正在精修，马上就好。",
  "生成期间可以离开，完成后结果会保留。",
  "正在合成自然语气与口型，确保不出戏。",
] as const;

// Map raw English status codes → Chinese. NEVER echo a raw code to the user.
const STATUS_CN: Record<string, string> = {
  "": "提交中",
  提交中: "提交中",
  IN_QUEUE: "排队中",
  IN_PROGRESS: "生成中",
  COMPLETED: "完成",
  FAILED: "生成失败",
};

function mmss(totalSec: number): string {
  const t = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(t / 60);
  const s = t % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

type StageState = "done" | "active" | "pending";

function computeStages(elapsed: number, completed: boolean): StageState[] {
  if (completed) return ["done", "done", "done", "done"];
  return [
    "done", // ① 配音就绪 — already complete (audio made in step ③)
    elapsed >= STAGE2_DONE ? "done" : "active", // ② 口型对齐
    elapsed >= STAGE3_DONE ? "done" : elapsed >= STAGE2_DONE ? "active" : "pending", // ③ 渲染合成
    elapsed >= STAGE3_DONE ? "active" : "pending", // ④ 输出成片 — done only on COMPLETED
  ];
}

export default function GenerationProgress({
  status,
  startedAt,
  previewUrl,
}: {
  status: string;
  startedAt: number;
  // Accepted for the reusable prop shape but intentionally not consumed: the
  // bar/stage math is a fixed elapsed-time formula, and the page's estSeconds is
  // the *spoken-audio* length, not a render ETA. ETA copy is the fixed "预计 1–2 分钟".
  estSeconds?: number;
  previewUrl?: string;
}) {
  // Stable time origin — guard a falsy/0 startedAt so elapsed can't explode.
  const baseRef = useRef<number>(startedAt && startedAt > 0 ? startedAt : Date.now());
  useEffect(() => {
    if (startedAt && startedAt > 0) baseRef.current = startedAt;
  }, [startedAt]);

  const completed = status === "COMPLETED";
  const failed = status === "FAILED";

  // ── single 1s ticker drives elapsed, timer, stages and bar pct ──────────────
  const [elapsed, setElapsed] = useState(() =>
    Math.max(0, (Date.now() - baseRef.current) / 1000),
  );
  useEffect(() => {
    const tick = () => setElapsed(Math.max(0, (Date.now() - baseRef.current) / 1000));
    tick();
    if (completed || failed) return; // freeze on terminal states
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [completed, failed]);

  // ── rotating reassurance copy (own 4s interval, frozen on terminal) ─────────
  const [copyIdx, setCopyIdx] = useState(0);
  useEffect(() => {
    if (completed || failed) return;
    const id = setInterval(() => setCopyIdx((i) => (i + 1) % COPY.length), 4000);
    return () => clearInterval(id);
  }, [completed, failed]);

  // ── FAILED: hide loader/checklist/bar, show a calm failed marker ────────────
  // (The page renders the permanent reassurance + 返回重试 button below us.)
  if (failed) {
    return (
      <div style={{ maxWidth: 460, margin: "0 auto", textAlign: "center" }}>
        <div
          aria-hidden
          style={{
            width: 56,
            height: 56,
            margin: "8px auto 14px",
            borderRadius: "50%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#ff5470",
            fontSize: 28,
            border: "1px solid rgba(255,84,112,0.4)",
            background: "rgba(255,84,112,0.10)",
          }}
        >
          !
        </div>
        <p style={{ color: C.text, fontSize: 15, fontWeight: 600 }}>生成失败</p>
        <p style={{ color: C.faint, fontSize: 12, marginTop: 6 }}>状态：生成失败</p>
      </div>
    );
  }

  const stages = computeStages(elapsed, completed);

  // Status text (Chinese only). Elapsed-driven "即将完成" override near the end.
  let statusCN = STATUS_CN[status] ?? "生成中";
  if (status === "IN_PROGRESS" && elapsed >= NEAR_DONE) statusCN = "即将完成";

  // Bar pct — asymptotic toward 90%, only COMPLETED reaches 100%.
  const pct = completed ? 100 : 90 * (1 - Math.exp(-elapsed / 22));

  return (
    <div style={{ maxWidth: 460, margin: "0 auto", textAlign: "center" }}>
      {/* §6 — user's own clip thumbnail with a subtle processing sheen */}
      {previewUrl && (
        <div style={{ margin: "0 auto 16px" }}>
          <div
            style={{
              position: "relative",
              width: 96,
              height: 170,
              margin: "0 auto",
              borderRadius: 12,
              overflow: "hidden",
              border: `1px solid ${C.border}`,
              background: "#000",
              boxShadow: "0 0 0 1px var(--et-accent-glow)",
            }}
          >
            <video
              src={previewUrl}
              muted
              playsInline
              preload="metadata"
              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
            />
            {/* diagonal light sweep — reuses shimmerRGB; reduced-motion strips it */}
            <div
              className="et-load-shimmer"
              aria-hidden
              style={{
                position: "absolute",
                inset: 0,
                background:
                  "linear-gradient(105deg, transparent 30%, rgba(var(--et-accent-rgb),0.18) 50%, transparent 70%)",
                backgroundSize: "200% 100%",
                pointerEvents: "none",
              }}
            />
          </div>
          <div style={{ color: C.sub, fontSize: 12, marginTop: 8 }}>你的视频正在生成</div>
        </div>
      )}

      {/* §1 / §7 — animated loader, or success check on COMPLETED */}
      <div
        style={{
          position: "relative",
          width: completed ? 56 : 72,
          height: completed ? 56 : 72,
          margin: "14px auto 18px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
        aria-hidden
      >
        {completed ? (
          <div
            className="et-load-check"
            style={{
              width: 56,
              height: 56,
              borderRadius: "50%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "var(--et-accent-glow)",
              boxShadow: "0 0 24px var(--et-accent-glow)",
              color: C.ok,
              fontSize: 28,
              fontWeight: 700,
            }}
          >
            ✓
          </div>
        ) : (
          <>
            {/* Layer C — expanding halo (single, calm) */}
            <div
              className="et-load-halo"
              style={{
                position: "absolute",
                width: 72,
                height: 72,
                borderRadius: "50%",
                border: "1px solid var(--et-accent-glow)",
              }}
            />
            {/* Layer A — rotating 270° arc ring */}
            <div
              className="et-load-ring"
              style={{
                position: "absolute",
                width: 72,
                height: 72,
                borderRadius: "50%",
                border: "2px solid transparent",
                borderTopColor: C.primary,
                borderRightColor: C.primary,
                borderBottomColor: "var(--et-accent-glow)",
                borderLeftColor: "var(--et-accent-glow)",
              }}
            />
            {/* Layer B — breathing core orb */}
            <div
              className="et-load-orb"
              style={{
                width: 26,
                height: 26,
                borderRadius: "50%",
                background: "var(--et-accent-soft)",
                boxShadow: "0 0 24px var(--et-accent-glow)",
              }}
            />
          </>
        )}
      </div>

      {/* headline */}
      <p style={{ color: C.text, fontSize: 15, fontWeight: 600, margin: 0 }}>
        {completed ? "口播视频已生成" : "正在合成数字人口播视频…"}
      </p>

      {/* §5 — Chinese status (never raw English) */}
      <p style={{ color: C.faint, fontSize: 12, marginTop: 6 }}>状态：{statusCN}</p>

      {/* §2 — staged checklist (elapsed-driven) */}
      <div style={{ width: 300, maxWidth: "100%", margin: "18px auto 0", textAlign: "left" }}>
        {STAGES.map((label, i) => {
          const st = stages[i];
          const isDone = st === "done";
          const isActive = st === "active";
          return (
            <div
              key={label}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                height: 30,
                fontSize: 13,
              }}
            >
              {/* fixed-width 16px marker slot so labels never shift */}
              <span
                className="et-load-marker"
                style={{
                  width: 16,
                  height: 16,
                  flex: "0 0 16px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {isDone ? (
                  <span style={{ color: C.ok, fontSize: 16, lineHeight: 1 }}>✓</span>
                ) : isActive ? (
                  <span
                    className="et-load-dot"
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      background: C.primary,
                    }}
                  />
                ) : (
                  <span
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: "50%",
                      border: `1px solid ${C.border}`,
                    }}
                  />
                )}
              </span>
              <span
                style={{
                  color: isDone ? C.sub : isActive ? C.text : C.faint,
                  fontWeight: isActive ? 600 : 400,
                  textShadow: isActive ? "0 0 6px var(--et-accent-glow)" : "none",
                }}
              >
                {label}
              </span>
            </div>
          );
        })}
      </div>

      {/* §3 — elapsed timer + asymptotic progress bar */}
      <div style={{ margin: "18px auto 0" }}>
        <div
          style={{
            fontSize: 12,
            color: C.faint,
            letterSpacing: "0.3px",
            marginBottom: 8,
          }}
        >
          已用时 {mmss(elapsed)} · 预计 1–2 分钟
        </div>
        <div
          style={{
            width: "min(100%, 360px)",
            height: 4,
            margin: "0 auto",
            borderRadius: 999,
            background: "rgba(255,255,255,0.06)",
            overflow: "hidden",
          }}
        >
          <div
            className={completed ? "et-load-bar-done" : "et-load-bar"}
            style={{
              width: `${pct}%`,
              height: "100%",
              borderRadius: 999,
              background: "var(--et-accent-gradient)",
            }}
          />
        </div>
      </div>

      {/* §4 — rotating reassurance line (cross-fade via brandFadeUp) */}
      <div
        style={{
          minHeight: 36,
          lineHeight: 1.6,
          maxWidth: 340,
          margin: "14px auto 0",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {!completed && (
          <span
            key={copyIdx}
            className="et-load-copy"
            style={{ fontSize: 12.5, color: C.sub, textAlign: "center" }}
          >
            {COPY[copyIdx]}
          </span>
        )}
      </div>
    </div>
  );
}
